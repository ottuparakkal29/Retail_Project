import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  IndianRupee,
  Save,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';

import { errorMessage } from '../../api';
import {
  AttendanceRow,
  AttendanceStatus,
  Employee,
  loadAttendance,
  loadEmployees,
  saveAttendance,
} from '../../staffApi';
import { ToastMessage } from '../../types/inventory';
import { formatINR, formatPhone, tallyOf } from '../../utils/payroll';
import { today } from '../purchases/draft';
import { LoadProblem, StatCard } from './StatCard';

interface AttendanceViewProps {
  shopId: string;
  shopName: string;
  onOpenPayroll: () => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

const STATUSES = [
  {
    value: 'present',
    label: 'Present',
    chosen: 'bg-[#F0FDF4] text-[#15803D] ring-1 ring-[#86EFAC]',
    tone: 'text-[#15803D]',
  },
  {
    value: 'half_day',
    label: 'Half Day (0.5)',
    chosen: 'bg-[#FEF3C7] text-[#B45309] ring-1 ring-[#FCD34D]',
    tone: 'text-[#B45309]',
  },
  {
    value: 'absent',
    label: 'Absent',
    chosen: 'bg-[#FEF2F2] text-[#DC2626] ring-1 ring-[#FCA5A5]',
    tone: 'text-[#DC2626]',
  },
] as const;

const DAY_BUTTON =
  'inline-flex h-10 items-center gap-1 whitespace-nowrap rounded-xl border border-[#E5E7EB] bg-[#FAFAF9] px-3 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-[#F5F5F4] disabled:opacity-40';

const formatDay = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { ...options, timeZone: 'UTC' });

function shiftDay(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/** What the day does to the pay, e.g. +₹650 for a daily wage or −₹500 for a monthly salary. */
function payEffect({ salary_type, rate_rupees }: Employee, status: AttendanceStatus): string {
  if (salary_type === 'daily') {
    if (status === 'absent') return '₹0';
    return `+${formatINR(status === 'present' ? rate_rupees : rate_rupees * 0.5)}`;
  }
  if (status === 'present') return 'Full pay';
  return `−${formatINR(status === 'half_day' ? rate_rupees / 60 : rate_rupees / 30)}`;
}

/** Everybody starts as present, so only half days and absences are tapped. */
export const AttendanceView: React.FC<AttendanceViewProps> = ({
  shopId,
  shopName,
  onOpenPayroll,
  onToast,
}) => {
  const now = today();
  // null for today, so a page left open moves on to the next day.
  const [chosen, setChosen] = useState<string | null>(null);
  const date = chosen ?? now;
  const month = date.slice(0, 7);
  const [staff, setStaff] = useState<Employee[] | null>(null);
  // For each month like 2026-12 that was opened.
  const [attendance, setAttendance] = useState<Record<string, AttendanceRow[]>>({});
  const [problem, setProblem] = useState('');
  // Tapped but not saved, for each day.
  const [drafts, setDrafts] = useState<Record<string, Record<string, AttendanceStatus>>>({});
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);

  // Only the newest load of a month may update it.
  const loadIds = useRef<Record<string, number>>({});
  const refresh = useCallback(() => {
    const id = (loadIds.current[month] ?? 0) + 1;
    loadIds.current[month] = id;
    return Promise.all([loadEmployees(shopId), loadAttendance(shopId, month)]).then(
      ([employees, rows]) => {
        if (id !== loadIds.current[month]) return;
        setStaff(employees);
        setAttendance((all) => ({ ...all, [month]: rows }));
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

  // Not while the month is loading for the first time.
  const isReady = !!staff && month in attendance;
  const active = (staff ?? []).filter((employee) => employee.is_active);
  const rows = attendance[month] ?? [];
  const saved = new Map(
    rows.filter((row) => row.attendance_date === date).map((row) => [row.employee_id, row.status])
  );
  const draft = drafts[date] ?? {};
  const statusOf = (id: string): AttendanceStatus => draft[id] ?? saved.get(id) ?? 'present';
  const isSaved = active.length > 0 && active.every(({ id }) => saved.get(id) === statusOf(id));

  const countOf = (status: AttendanceStatus) =>
    active.filter(({ id }) => statusOf(id) === status).length;
  const wageCost = active
    .filter((employee) => employee.salary_type === 'daily')
    .reduce((sum, { id, rate_rupees }) => {
      const part = { present: 1, half_day: 0.5, absent: 0 }[statusOf(id)];
      return sum + rate_rupees * part;
    }, 0);
  const monthName = formatDay(date, { month: 'short', year: 'numeric' });

  const mark = (marks: Record<string, AttendanceStatus>) =>
    setDrafts({ ...drafts, [date]: { ...draft, ...marks } });

  const handleSave = async () => {
    if (savingRef.current || !isReady) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await saveAttendance(date, Object.fromEntries(active.map(({ id }) => [id, statusOf(id)])));
      await refresh();
      setDrafts((all) => ({ ...all, [date]: {} }));
      onToast({
        type: 'success',
        title: 'Attendance saved',
        description: `${active.length} staff on ${formatDay(date, { day: '2-digit', month: 'short', year: 'numeric' })}`,
      });
    } catch (error) {
      onToast({ type: 'error', title: 'Not saved', description: errorMessage(error) });
    }
    savingRef.current = false;
    setSaving(false);
  };
  const saveLabel = saving ? 'Saving…' : isSaved ? 'Saved · Update' : 'Save Attendance';

  return (
    <div className="text-[#1C1917]">
      {problem && (
        <LoadProblem what="Attendance" problem={problem} onRetry={() => void refresh()} />
      )}
      <section
        aria-label="Attendance day"
        className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6"
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#57534E]">
              <CalendarCheck className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
              <span className="font-semibold text-[#1C1917]">{shopName}</span>
              <span aria-hidden="true">·</span>
              <span>Daily Attendance Register</span>
            </div>
            <h1 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
              {date === now ? 'Mark Today’s Attendance' : 'Mark Attendance'}
            </h1>
            <p className="mt-0.5 text-xs text-[#78716C]">
              Everyone starts as Present. Tap only Half Day or Absent, then save once. It goes into
              the salary bill by itself.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5 max-sm:flex-col max-sm:items-stretch">
            <button
              type="button"
              onClick={onOpenPayroll}
              className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#E5E7EB] bg-white px-4 text-xs font-semibold transition-colors hover:bg-[#F5F5F4]"
            >
              <BookOpen className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
              Open Salary Bill
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={active.length === 0 || saving || !isReady}
              className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#15803D] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-50"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {saveLabel}
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-3 border-t border-[#F5F5F4] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setChosen(shiftDay(date, -1))}
              className={DAY_BUTTON}
            >
              <ChevronLeft className="h-4 w-4 text-[#57534E]" aria-hidden="true" />
              Previous Day
            </button>
            <label className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 text-xs font-bold text-[#14532D] focus-within:ring-2 focus-within:ring-[#15803D]/30">
              <Calendar className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
              <span className="sr-only">Attendance date</span>
              <input
                type="date"
                value={date}
                min="2000-01-01"
                max={now}
                onChange={({ target: { value } }) => {
                  if (value >= '2000-01-01' && value <= now)
                    setChosen(value === now ? null : value);
                }}
                className="bg-transparent font-mono text-xs font-bold text-[#14532D] focus:outline-none"
              />
            </label>
            <button
              type="button"
              disabled={date >= now}
              onClick={() => {
                const next = shiftDay(date, 1);
                setChosen(next >= now ? null : next);
              }}
              className={DAY_BUTTON}
            >
              Next Day
              <ChevronRight className="h-4 w-4 text-[#57534E]" aria-hidden="true" />
            </button>
            {date !== now && (
              <button
                type="button"
                onClick={() => setChosen(null)}
                className="inline-flex h-10 items-center whitespace-nowrap rounded-xl border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#15803D] transition-colors hover:bg-[#F0FDF4]"
              >
                Jump to Today
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="font-semibold">
              {formatDay(date, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}
            </span>
            <span role="status">
              {!isReady ? (
                <span className="text-[#78716C]">{problem ? '' : 'Loading…'}</span>
              ) : isSaved ? (
                <span className="inline-flex items-center gap-1 font-semibold text-[#15803D]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Saved
                </span>
              ) : (
                active.length > 0 && (
                  <span className="font-semibold text-[#B45309]">Not saved yet</span>
                )
              )}
            </span>
          </div>
        </div>
      </section>

      <section
        aria-label="Totals of the day"
        className="mt-5 grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 lg:grid-cols-4"
      >
        <StatCard
          label="Present"
          value={String(countOf('present'))}
          detail="Full day credited"
          tone="green"
          Icon={UserCheck}
        />
        <StatCard
          label="Half Day (0.5)"
          value={String(countOf('half_day'))}
          detail="Half shift logged"
          tone="amber"
          Icon={Clock}
          iconColor="text-[#B45309]"
        />
        <StatCard
          label="Absent"
          value={String(countOf('absent'))}
          detail="Leave / off day"
          tone="red"
          Icon={UserX}
          iconColor="text-[#DC2626]"
        />
        <StatCard
          label="Daily Wage Cost"
          value={formatINR(wageCost)}
          detail="Daily-rate staff for this day"
          Icon={IndianRupee}
        />
      </section>

      <section
        aria-label="Staff roll call"
        className="mt-6 overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white"
      >
        <div className="flex flex-col gap-3 border-b border-[#F5F5F4] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 className="text-base font-bold">Staff Roll Call ({active.length})</h2>
            <p className="text-xs text-[#78716C]">
              The month totals beside each person change as soon as you save.
            </p>
          </div>
          <button
            type="button"
            onClick={() => mark(Object.fromEntries(active.map(({ id }) => [id, 'present'])))}
            disabled={active.length === 0 || saving || !isReady}
            className="inline-flex h-9 items-center gap-1.5 self-start whitespace-nowrap rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 text-xs font-semibold text-[#15803D] transition-colors hover:bg-[#DCFCE7] disabled:opacity-50 sm:self-auto"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Mark All Present
          </button>
        </div>

        {active.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#78716C]">
            <Users className="mx-auto mb-2 h-6 w-6 text-[#A8A29E]" aria-hidden="true" />
            {staff ? (
              <>
                No staff yet.{' '}
                <button
                  type="button"
                  onClick={onOpenPayroll}
                  className="font-semibold text-[#15803D] underline underline-offset-2"
                >
                  Add your staff in Accounting
                </button>{' '}
                to take attendance.
              </>
            ) : problem ? (
              'Nothing to show yet.'
            ) : (
              'Loading…'
            )}
          </div>
        ) : (
          <ul
            aria-label="Staff"
            className={`divide-y divide-[#F5F5F4] transition-opacity ${isReady ? '' : 'opacity-50'}`}
          >
            {active.map((employee) => {
              const { id, name, role, phone, salary_type, rate_rupees } = employee;
              const status = statusOf(id);
              const tally = tallyOf(rows, id);
              return (
                <li
                  key={id}
                  className="flex flex-col gap-4 px-5 py-4 transition-colors hover:bg-[#FAFAF9]/75 sm:px-6 xl:flex-row xl:items-center xl:justify-between"
                >
                  <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="break-words text-sm font-bold">{name}</span>
                        <span className="rounded-md border border-[#E5E7EB] bg-[#FAFAF9] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums">
                          {formatINR(rate_rupees)}
                          {salary_type === 'daily' ? '/day' : '/mo'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#57534E]">
                        {role} ·{' '}
                        <span className="whitespace-nowrap tabular-nums text-[#78716C]">
                          {formatPhone(phone)}
                        </span>
                      </p>
                    </div>
                    <div className="xl:text-right">
                      <span className="block text-[11px] font-medium text-[#78716C]">
                        {monthName} saved tally
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#44403C]">
                        {tally.present}P · {tally.half}H · {tally.absent}A
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 xl:justify-end">
                    <div
                      role="group"
                      aria-label={`Attendance of ${name}`}
                      className="inline-flex rounded-xl border border-[#E5E7EB] bg-[#F5F5F4] p-1"
                    >
                      {STATUSES.map(({ value, label, chosen: color }) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={status === value}
                          disabled={saving || !isReady}
                          onClick={() => mark({ [id]: value })}
                          className={`whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-semibold transition-all sm:px-3.5 ${
                            status === value ? color : 'text-[#57534E] hover:text-[#1C1917]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <span
                      className={`text-right font-mono sm:w-[72px] text-xs font-bold tabular-nums max-sm:ml-auto ${
                        STATUSES.find(({ value }) => value === status)!.tone
                      }`}
                    >
                      {payEffect(employee, status)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {active.length > 0 && (
          <div className="flex flex-col gap-3 border-t border-[#E5E7EB] bg-[#FAFAF9] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs tabular-nums text-[#57534E]">
              <strong className="font-semibold text-[#1C1917]">{countOf('present')} Present</strong>
              {' · '}
              <strong className="font-semibold text-[#B45309]">
                {countOf('half_day')} Half Day
              </strong>
              {' · '}
              <strong className="font-semibold text-[#DC2626]">{countOf('absent')} Absent</strong>
              <span className="ml-2 text-[#78716C]">for the {monthName} salary sheet</span>
            </p>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || !isReady}
              className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#15803D] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-50"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? 'Saving…' : 'Save Attendance'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
