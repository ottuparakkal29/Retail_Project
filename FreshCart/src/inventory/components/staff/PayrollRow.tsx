import React, { useState } from 'react';
import { Check, CheckCircle2, FileText, Pencil, RotateCcw, Trash2 } from 'lucide-react';

import type { Employee, PayrollEntry } from '../../staffApi';
import {
  AttendanceTally,
  formatINR,
  formatPhone,
  PAYMENT_LABELS,
  salaryOf,
  syncedDays,
} from '../../utils/payroll';

interface NumberFieldProps {
  label: string;
  value: number;
  pattern: RegExp;
  max: number;
  disabled: boolean;
  className: string;
  onChange: (value: number) => void;
  /** Something was typed, and the person left the box. */
  onDone: () => void;
}

const NumberField: React.FC<NumberFieldProps> = ({
  label,
  value,
  pattern,
  max,
  disabled,
  className,
  onChange,
  onDone,
}) => {
  // Kept while typing, for things like "12." that are not a number yet.
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      disabled={disabled}
      value={text ?? String(value)}
      onFocus={(e) => e.target.select()}
      onChange={({ target }) => {
        if (!pattern.test(target.value) || Number(target.value) > max) return;
        setText(target.value);
        onChange(Number(target.value));
      }}
      onBlur={() => {
        if (text === null) return;
        setText(null);
        onDone();
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className={`h-9 rounded-lg border border-[#D6D3D1] bg-white font-mono text-xs tabular-nums text-[#1C1917] focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15 disabled:bg-[#FAFAF9] disabled:text-[#57534E] ${className}`}
    />
  );
};

// A table on a wide screen; on a narrow one each person is a card with named lines.
const CELL =
  'max-xl:flex max-xl:items-start max-xl:justify-between max-xl:gap-4 max-xl:px-5 max-xl:py-2 xl:px-2 xl:py-4 2xl:px-3';
const CellName: React.FC<{ children: string }> = ({ children }) => (
  <span aria-hidden="true" className="pt-2 text-[11px] font-semibold text-[#57534E] xl:hidden">
    {children}
  </span>
);

interface PayrollRowProps {
  employee: Employee;
  entry: PayrollEntry;
  tally: AttendanceTally;
  /** Being paid or undone. */
  busy: boolean;
  /** Changes what is shown; onSave keeps it. */
  onChange: (entry: PayrollEntry) => void;
  onSave: (entry: PayrollEntry) => void;
  onPay: () => void;
  onUndo: () => void;
  onOpenSlip: () => void;
  onEdit: () => void;
  onRemove: () => void;
}

export const PayrollRow: React.FC<PayrollRowProps> = ({
  employee,
  entry,
  tally,
  busy,
  onChange,
  onSave,
  onPay,
  onUndo,
  onOpenSlip,
  onEdit,
  onRemove,
}) => {
  const [confirmingUndo, setConfirmingUndo] = useState(false);
  const { slip } = entry;
  const isPaid = !!slip;
  // A paid salary stays as it was on that day.
  const { name, phone, role } = slip ?? employee;
  const isDaily = (slip ?? employee).salary_type === 'daily';
  const salary = salaryOf(employee, entry, tally);
  const isLeavePaid = slip?.is_leave_paid ?? entry.is_leave_paid;
  const marked = tally.present + tally.half + tally.absent;
  const isTyped = !isPaid && entry.days !== null;
  const locked = isPaid || busy;

  const set = (changes: Partial<PayrollEntry>) => onSave({ ...entry, ...changes });

  return (
    <tr
      className={`transition-colors max-xl:block max-xl:py-3 ${
        isPaid ? 'bg-[#F0FDF4]/45' : 'hover:bg-[#FAFAF9]/80'
      }`}
    >
      <th
        scope="row"
        className="font-normal max-xl:block max-xl:px-5 max-xl:py-2 xl:px-4 xl:py-4 2xl:px-6"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="break-words text-sm font-bold">{name}</p>
            <p className="mt-0.5 text-[11px] text-[#57534E]">
              {role} ·{' '}
              <span className="whitespace-nowrap tabular-nums text-[#78716C]">
                {formatPhone(phone)}
              </span>
            </p>
          </div>
          {employee.is_active && (
            <div className="flex shrink-0 items-center">
              <button
                type="button"
                onClick={onEdit}
                aria-label={`Edit ${name}`}
                title={`Edit ${name}’s rate`}
                className="inline-flex h-8 w-8 items-center xl:w-7 justify-center rounded-md text-[#78716C] transition-colors hover:bg-[#F5F5F4] hover:text-[#15803D]"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              {!isPaid && (
                <button
                  type="button"
                  onClick={onRemove}
                  aria-label={`Remove ${name}`}
                  title={`Remove ${name}`}
                  className="inline-flex h-8 w-8 items-center xl:w-7 justify-center rounded-md text-[#A8A29E] transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
      </th>

      <td className={CELL}>
        <CellName>Pay Type &amp; Rate</CellName>
        <div className="max-xl:text-right">
          <span className="block font-mono text-sm font-bold tabular-nums">
            {formatINR(slip?.rate ?? employee.rate_rupees)}
            <span className="text-xs font-medium text-[#78716C]">{isDaily ? '/day' : '/mo'}</span>
          </span>
          <span className="text-[11px] text-[#78716C]">
            {isDaily ? 'Daily Wage' : 'Monthly Fixed'}
          </span>
        </div>
      </td>

      <td className={CELL}>
        <CellName>Attendance</CellName>
        <div className="max-xl:text-right">
          <div className="flex items-center gap-1.5 max-xl:justify-end">
            <NumberField
              label={isDaily ? `Days worked by ${name}` : `Leave days of ${name}`}
              value={salary.days}
              pattern={/^\d{0,2}(\.5?)?$/}
              max={isDaily ? 31 : 30}
              disabled={locked}
              onChange={(days) => onChange({ ...entry, days })}
              onDone={() => onSave(entry)}
              className="w-16 px-2 text-center font-bold"
            />
            <span className="whitespace-nowrap text-[11px] text-[#57534E]">
              {isDaily ? 'days worked' : isLeavePaid ? 'paid leave' : 'unpaid leave'}
            </span>
          </div>
          <span className="mt-1 block text-[10px] tabular-nums text-[#78716C]">
            {isDaily
              ? `Gross: ${formatINR(salary.gross)}`
              : isLeavePaid
                ? 'Paid leave, no deduction'
                : salary.deduction > 0
                  ? `−${formatINR(salary.deduction)} deduction`
                  : 'Full month pay'}
          </span>
          {(marked > 0 || isTyped) && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold tabular-nums max-xl:justify-end">
              <span className={isTyped ? 'text-[#B45309]' : 'text-[#15803D]'}>
                {tally.present}P · {tally.half}H · {tally.absent}A {isTyped ? '(typed)' : 'synced'}
              </span>
              {isTyped && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => set({ days: null })}
                  title={`Use the attendance: ${syncedDays(employee, tally)}`}
                  className="text-[#15803D] underline hover:text-[#166534]"
                >
                  Reset
                </button>
              )}
            </div>
          )}
          {!isPaid && !isDaily && salary.days > 0 && (
            <button
              type="button"
              aria-pressed={entry.is_leave_paid}
              disabled={busy}
              onClick={() => set({ is_leave_paid: !entry.is_leave_paid })}
              className={`mt-1.5 inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                entry.is_leave_paid
                  ? 'border-[#86EFAC] bg-[#F0FDF4] text-[#15803D]'
                  : 'border-[#E5E7EB] bg-white text-[#57534E] hover:border-[#BBF7D0] hover:text-[#15803D]'
              }`}
            >
              <Check
                className={`h-2.5 w-2.5 ${entry.is_leave_paid ? '' : 'opacity-40'}`}
                aria-hidden="true"
              />
              Paid Leave: No Deduction
            </button>
          )}
        </div>
      </td>

      <td className={CELL}>
        <CellName>Advance Deducted (₹)</CellName>
        <div className="relative w-28 xl:w-24">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-[#78716C]">
            ₹
          </span>
          <NumberField
            label={`Advance deducted for ${name}`}
            value={salary.advance}
            pattern={/^\d{0,7}$/}
            max={9999999}
            disabled={locked}
            onChange={(advance_rupees) => onChange({ ...entry, advance_rupees })}
            onDone={() => onSave(entry)}
            className="w-full pl-6 pr-2 font-semibold"
          />
        </div>
      </td>

      <td className={`${CELL} xl:text-right`}>
        <CellName>Net Payable</CellName>
        <span
          className={`font-mono text-base font-bold tabular-nums ${isPaid ? 'text-[#15803D]' : ''}`}
        >
          {formatINR(salary.net)}
        </span>
      </td>

      <td className={CELL}>
        <CellName>Mode</CellName>
        <div
          role="group"
          aria-label={`Pay ${name} by`}
          className="inline-flex rounded-lg border border-[#E5E7EB] bg-[#FAFAF9] p-0.5"
        >
          {(['upi', 'cash'] as const).map((method) => (
            <button
              key={method}
              type="button"
              aria-pressed={entry.payment_method === method}
              disabled={locked}
              onClick={() => set({ payment_method: method })}
              className={`rounded-md px-2.5 py-1 text-[11px] xl:px-2 font-semibold transition-colors ${
                entry.payment_method === method
                  ? 'bg-white text-[#14532D] shadow-sm'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              {PAYMENT_LABELS[method]}
            </button>
          ))}
        </div>
      </td>

      <td className="max-xl:block max-xl:px-5 max-xl:py-2 xl:px-4 xl:py-4 2xl:px-6 xl:text-right">
        {isPaid ? (
          <div className="inline-flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onOpenSlip}
              aria-label={`Slip of ${name}`}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 text-xs font-semibold text-[#15803D] transition-colors hover:bg-[#DCFCE7]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Paid · Slip
            </button>
            <button
              type="button"
              disabled={busy}
              aria-label={confirmingUndo ? `Yes, undo ${name}’s payment` : `Undo ${name}’s payment`}
              title="Undo the payment to change it"
              onClick={() => {
                setConfirmingUndo(!confirmingUndo);
                if (confirmingUndo) onUndo();
              }}
              onBlur={() => setConfirmingUndo(false)}
              className={`inline-flex h-9 min-w-9 items-center justify-center whitespace-nowrap rounded-lg border px-2 text-xs font-semibold transition-colors ${
                confirmingUndo
                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
                  : 'border-[#E5E7EB] bg-white text-[#78716C] hover:bg-[#F5F5F4] hover:text-[#1C1917]'
              }`}
            >
              {confirmingUndo ? 'Undo?' : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={onPay}
            aria-label={`Pay ${name} and generate slip`}
            className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#15803D] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-60 max-xl:h-11 max-xl:w-full"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            {busy ? 'Paying…' : 'Pay & Generate Slip'}
          </button>
        )}
      </td>
    </tr>
  );
};
