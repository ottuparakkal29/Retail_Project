import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  IndianRupee,
  Plus,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';

import { errorMessage } from '../../api';
import {
  AttendanceRow,
  DayBookRow,
  Employee,
  loadAttendance,
  loadDayBook,
  loadEmployees,
  loadPayroll,
  PayrollEntry,
  paySalary,
  savePayrollEntry,
  undoSalary,
} from '../../staffApi';
import { Product, ProductVariant, ToastMessage } from '../../types/inventory';
import { monthLabel, monthOf } from '../../utils/expense';
import { emptyEntry, formatINR, PAYMENT_LABELS, salaryOf, tallyOf } from '../../utils/payroll';
import { DayBook } from './DayBook';
import { EmployeeDialog } from './EmployeeDialog';
import { PayrollRow } from './PayrollRow';
import { ProfitLoss } from './ProfitLoss';
import { RemoveEmployeeDialog } from './RemoveEmployeeDialog';
import { SalarySlip } from './SalarySlip';
import { LoadProblem, StatCard } from './StatCard';

interface AccountingViewProps {
  shopId: string;
  shopName: string;
  products: Product[];
  variants: ProductVariant[];
  onOpenAttendance: () => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

interface MonthData {
  staff: Employee[];
  attendance: AttendanceRow[];
  payroll: PayrollEntry[];
  dayBook: DayBookRow[];
}

const MONTHS_SHOWN = 12;
const HEADS = [
  'Employee & Role',
  'Pay Type & Rate',
  'Attendance',
  'Advance Deducted (₹)',
  'Net Payable',
  'Mode',
  'Payout Action',
];

/** This month and the ones before it, like 2026-12. */
function recentMonths(): string[] {
  const now = new Date();
  return Array.from({ length: MONTHS_SHOWN }, (_, back) =>
    monthOf(new Date(now.getFullYear(), now.getMonth() - back, 1))
  );
}

/** Staff salaries, and the month's money in and out. */
export const AccountingView: React.FC<AccountingViewProps> = ({
  shopId,
  shopName,
  products,
  variants,
  onOpenAttendance,
  onToast,
}) => {
  const [tab, setTab] = useState<'payroll' | 'daybook' | 'pnl'>('payroll');
  const thisMonth = monthOf(new Date());
  const [chosen, setChosen] = useState<string | null>(null);
  const month = chosen ?? thisMonth;
  const [data, setData] = useState<Record<string, MonthData>>({});
  const [problem, setProblem] = useState('');
  // Typed but maybe not saved yet, by month and person.
  const [edits, setEdits] = useState<Record<string, PayrollEntry>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const busyRef = useRef(false);
  const [slipOf, setSlipOf] = useState<{ month: string; id: string } | null>(null);
  const [editing, setEditing] = useState<Employee | 'new' | null>(null);
  const [removing, setRemoving] = useState<Employee | null>(null);

  // Only the newest load of a month may update it.
  const loadIds = useRef<Record<string, number>>({});
  const refresh = useCallback(() => {
    const id = (loadIds.current[month] ?? 0) + 1;
    loadIds.current[month] = id;
    return Promise.all([
      loadEmployees(shopId),
      loadAttendance(shopId, month),
      loadPayroll(shopId, month),
      loadDayBook(month),
    ]).then(
      ([staff, attendance, payroll, dayBook]) => {
        if (id !== loadIds.current[month]) return;
        setData((all) => ({ ...all, [month]: { staff, attendance, payroll, dayBook } }));
        setProblem('');
      },
      (error) => {
        if (id === loadIds.current[month]) setProblem(errorMessage(error));
      }
    );
  }, [shopId, month]);
  useEffect(() => {
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  // Nothing while the month is loading for the first time.
  const current = data[month] as MonthData | undefined;
  const entryOf = (id: string): PayrollEntry => {
    const saved = current?.payroll.find((entry) => entry.employee_id === id);
    return saved?.slip ? saved : (edits[`${month} ${id}`] ?? saved ?? emptyEntry(id));
  };
  // Someone who left still shows in the months they were paid.
  const rows = (current?.staff ?? [])
    .map((employee) => {
      const entry = entryOf(employee.id);
      const tally = tallyOf(current!.attendance, employee.id);
      return { employee, entry, tally, salary: salaryOf(employee, entry, tally) };
    })
    .filter(({ employee, entry }) => employee.is_active || entry.slip);
  const active = rows.filter(({ employee }) => employee.is_active);
  const paidRows = rows.filter(({ entry }) => entry.slip);
  const total = rows.reduce((sum, { salary }) => sum + salary.net, 0);
  const paid = paidRows.reduce((sum, { salary }) => sum + salary.net, 0);
  const daily = active.filter(({ employee }) => employee.salary_type === 'daily').length;
  const slipEntry =
    slipOf && data[slipOf.month]?.payroll.find(({ employee_id }) => employee_id === slipOf.id);

  const change = (entry: PayrollEntry) =>
    setEdits((all) => ({ ...all, [`${month} ${entry.employee_id}`]: entry }));

  // One after the other, so an older one cannot arrive last.
  const saves = useRef<Promise<void>>(Promise.resolve());
  const save = (entry: PayrollEntry) => {
    const key = `${month} ${entry.employee_id}`;
    if (entry === current?.payroll.find((saved) => saved.employee_id === entry.employee_id)) return;
    change(entry);
    saves.current = saves.current.then(async () => {
      try {
        await savePayrollEntry(month, entry);
      } catch (error) {
        onToast({ type: 'error', title: 'Not saved', description: errorMessage(error) });
        await refresh();
        return;
      }
      await refresh();
      // Something newer may have been typed since.
      setEdits((all) => {
        if (all[key] !== entry) return all;
        const { [key]: _saved, ...rest } = all;
        return rest;
      });
    });
  };

  /** Pays or undoes one salary at a time. */
  const run = async (employeeId: string, action: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyId(employeeId);
    // One typed just before the click may still be on its way.
    await saves.current;
    try {
      await action();
    } catch (error) {
      onToast({ type: 'error', title: 'Not done', description: errorMessage(error) });
      await refresh();
    }
    busyRef.current = false;
    setBusyId(null);
  };

  const handlePay = ({ employee, entry, salary }: (typeof rows)[number]) =>
    run(employee.id, async () => {
      if (salary.gross <= 0)
        throw new Error(`${employee.name} has no days worked in ${monthLabel(month)}.`);
      if (salary.advance > salary.gross)
        throw new Error(`The advance is more than the salary of ${formatINR(salary.gross)}.`);
      await paySalary(month, entry, salary.net);
      await refresh();
      setSlipOf({ month, id: employee.id });
      onToast({
        type: 'success',
        title: `${employee.name} is paid`,
        description: `${formatINR(salary.net)} by ${PAYMENT_LABELS[entry.payment_method]}, added to Expenses`,
      });
    });

  const handleUndo = (employee: Employee) =>
    run(employee.id, async () => {
      await undoSalary(employee.id, month);
      await refresh();
      onToast({
        type: 'info',
        title: 'Payment undone',
        description: `${employee.name}: taken out of Expenses too`,
      });
    });

  const closeSlip = useCallback(() => setSlipOf(null), []);
  const closeEditing = useCallback(() => setEditing(null), []);
  const closeRemoving = useCallback(() => setRemoving(null), []);

  const tabs = [
    { id: 'payroll', label: 'Staff Payroll', Icon: Users },
    {
      id: 'daybook',
      label: current ? `Day Book (${current.dayBook.length})` : 'Day Book',
      Icon: BookOpen,
    },
    { id: 'pnl', label: 'Profit & Loss', Icon: TrendingUp },
  ] as const;

  return (
    <div className="text-[#1C1917]">
      {problem && (
        <LoadProblem what="Accounting" problem={problem} onRetry={() => void refresh()} />
      )}
      <section
        aria-label="Accounting"
        className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6"
      >
        <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#57534E]">
              <BookOpen className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
              <span className="font-semibold text-[#1C1917]">{shopName}</span>
              <span aria-hidden="true">·</span>
              <span>Accounting Module</span>
            </div>
            <h1 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
              Staff Salary &amp; Payroll
            </h1>
            <p className="mt-0.5 text-xs text-[#78716C]">
              Set each pay rate once. Attendance and advances are worked out for you, and every
              salary you pay goes into your Day Book and Profit &amp; Loss.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5 max-sm:flex-col max-sm:items-stretch">
            <label className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 text-xs font-semibold focus-within:ring-2 focus-within:ring-[#15803D]/30">
              <Calendar className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
              <span className="sr-only">Salary month</span>
              <select
                value={month}
                onChange={({ target: { value } }) => setChosen(value === thisMonth ? null : value)}
                className="grow bg-transparent text-xs font-semibold focus:outline-none"
              >
                {recentMonths().map((value) => (
                  <option key={value} value={value}>
                    {monthLabel(value)}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={onOpenAttendance}
              className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 text-xs font-semibold text-[#15803D] transition-colors hover:bg-[#DCFCE7]"
            >
              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
              Mark Attendance
            </button>
            <button
              type="button"
              onClick={() => setEditing('new')}
              className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#15803D] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#166534]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Employee
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#F5F5F4] pt-4">
          <div
            role="group"
            aria-label="Accounting sections"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-[#F5F5F4] p-1"
          >
            {tabs.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={tab === id}
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-all sm:px-3.5 ${
                  tab === id
                    ? 'bg-white text-[#1C1917] shadow-sm'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
          <p className="text-xs tabular-nums text-[#57534E]">
            Salary Expense Posted:{' '}
            <strong className="font-mono font-bold text-[#15803D]">{formatINR(paid)}</strong>
          </p>
        </div>
      </section>

      {tab === 'payroll' && (
        <>
          <section
            aria-label="Totals of the month"
            className="mt-5 grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 lg:grid-cols-4"
          >
            <StatCard
              label="Active Staff"
              value={String(active.length)}
              detail={`${active.length - daily} monthly · ${daily} daily wage`}
              Icon={Users}
            />
            <StatCard
              label="Total Net Payable"
              value={formatINR(total)}
              detail={`For ${monthLabel(month)}`}
              Icon={IndianRupee}
            />
            <StatCard
              label="Paid This Month"
              value={formatINR(paid)}
              detail={`${paidRows.length} of ${rows.length} staff paid`}
              tone="paid"
              Icon={CheckCircle2}
            />
            <StatCard
              label="Balance Remaining"
              value={formatINR(total - paid)}
              detail={
                rows.length > 0 && paidRows.length === rows.length
                  ? 'All salaries cleared'
                  : 'Pending salary payout'
              }
              tone="due"
              Icon={Wallet}
              iconColor="text-[#B45309]"
            />
          </section>

          <section
            aria-label="Salary sheet"
            className="mt-6 overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F5F5F4] px-5 py-4 sm:px-6">
              <div>
                <h2 className="text-base font-bold">Salary Sheet: {monthLabel(month)}</h2>
                <p className="text-xs text-[#78716C]">
                  Days come from the attendance. Type another number to change them before paying.
                </p>
              </div>
              <span className="font-mono text-xs tabular-nums text-[#57534E]">
                Monthly base: 30-day cycle
              </span>
            </div>
            {rows.length === 0 ? (
              <p role="status" className="px-6 py-12 text-center text-sm text-[#78716C]">
                {current ? (
                  <>
                    No employees yet. Press <strong>Add Employee</strong> to set the first pay rate.
                  </>
                ) : problem ? (
                  'Nothing to show yet.'
                ) : (
                  'Loading…'
                )}
              </p>
            ) : (
              <table className="w-full text-left text-xs max-xl:block">
                <thead className="max-xl:sr-only">
                  <tr className="border-b border-[#F5F5F4] bg-[#FAFAF9] text-[11px] font-semibold text-[#57534E]">
                    {HEADS.map((head, index) => (
                      <th
                        key={head}
                        scope="col"
                        className={`py-3 ${
                          index === 0 || index === HEADS.length - 1
                            ? 'px-4 2xl:px-6'
                            : 'px-2 2xl:px-3'
                        } ${index === 4 || index === HEADS.length - 1 ? 'text-right' : ''}`}
                      >
                        {head}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F5F5F4] max-xl:block">
                  {rows.map((row) => {
                    const { employee, entry, tally } = row;
                    return (
                      <PayrollRow
                        key={`${month} ${employee.id}`}
                        employee={employee}
                        entry={entry}
                        tally={tally}
                        busy={busyId === employee.id}
                        onChange={change}
                        onSave={save}
                        onPay={() => void handlePay(row)}
                        onUndo={() => void handleUndo(employee)}
                        onOpenSlip={() => setSlipOf({ month, id: employee.id })}
                        onEdit={() => setEditing(employee)}
                        onRemove={() => setRemoving(employee)}
                      />
                    );
                  })}
                </tbody>
              </table>
            )}
            <p className="border-t border-[#F5F5F4] px-5 py-3 text-xs text-[#78716C] sm:px-6">
              When you give an advance, add it in Expenses as Salary on that day. Here it is only
              taken off what you still pay.
            </p>
          </section>
        </>
      )}
      {tab === 'daybook' && <DayBook rows={current?.dayBook ?? null} month={month} />}
      {tab === 'pnl' && (
        <ProfitLoss shopId={shopId} products={products} variants={variants} month={month} />
      )}

      {editing && (
        <EmployeeDialog
          shopId={shopId}
          shopName={shopName}
          employee={editing === 'new' ? undefined : editing}
          onClose={closeEditing}
          onSaved={({ name, rate_rupees, salary_type }) => {
            onToast({
              type: 'success',
              title: editing === 'new' ? 'Employee added' : 'Employee saved',
              description: `${name} · ${formatINR(rate_rupees)}${salary_type === 'daily' ? '/day' : '/mo'}`,
            });
            void refresh();
          }}
        />
      )}
      {removing && (
        <RemoveEmployeeDialog
          shopId={shopId}
          employee={removing}
          onClose={closeRemoving}
          onRemoved={() => {
            onToast({ type: 'info', title: 'Employee removed', description: removing.name });
            void refresh();
          }}
        />
      )}
      {slipOf && slipEntry?.slip && slipEntry.paid_at && (
        <SalarySlip
          shopName={shopName}
          month={slipOf.month}
          entry={{ ...slipEntry, slip: slipEntry.slip, paid_at: slipEntry.paid_at }}
          onClose={closeSlip}
        />
      )}
    </div>
  );
};
