import type {
  AttendanceRow,
  AttendanceStatus,
  Employee,
  PayrollEntry,
  SalarySlipData,
} from '../staffApi';

/** For example ₹15,000. */
export const formatINR = (amount: number) => `₹${Math.round(amount).toLocaleString('en-IN')}`;

/** For example +91 98472 10345. */
export const formatPhone = (phone: string) => `+91 ${phone.slice(0, 5)} ${phone.slice(5)}`;

export const PAYMENT_LABELS = { cash: 'Cash', upi: 'GPay', bank: 'Bank' };

export interface AttendanceTally {
  present: number;
  half: number;
  absent: number;
}

/** A month's attendance of one person. */
export function tallyOf(rows: AttendanceRow[], employeeId: string): AttendanceTally {
  const count = (status: AttendanceStatus) =>
    rows.filter((row) => row.employee_id === employeeId && row.status === status).length;
  return { present: count('present'), half: count('half_day'), absent: count('absent') };
}

/** Days worked for a daily wage, days of leave for a monthly salary. */
export const syncedDays = (employee: Employee, { present, half, absent }: AttendanceTally) =>
  (employee.salary_type === 'daily' ? present : absent) + half * 0.5;

export const emptyEntry = (employeeId: string): PayrollEntry => ({
  employee_id: employeeId,
  days: null,
  is_leave_paid: false,
  advance_rupees: 0,
  payment_method: 'upi',
  paid_at: null,
  slip: null,
});

export type Salary = Pick<SalarySlipData, 'days' | 'deduction' | 'gross' | 'advance' | 'net'>;

/** Works a salary out as pay_salary in the database does. A paid one stays as on its slip. */
export function salaryOf(employee: Employee, entry: PayrollEntry, tally: AttendanceTally): Salary {
  if (entry.slip) return entry.slip;
  const days = entry.days ?? syncedDays(employee, tally);
  const rate = employee.rate_rupees;
  const isDaily = employee.salary_type === 'daily';
  // A month counts as 30 days.
  const deduction =
    isDaily || entry.is_leave_paid ? 0 : Math.min(rate, Math.round((days * rate) / 30));
  const gross = isDaily ? Math.round(days * rate) : rate - deduction;
  const advance = entry.advance_rupees;
  return { days, deduction, gross, advance, net: Math.max(0, gross - advance) };
}
