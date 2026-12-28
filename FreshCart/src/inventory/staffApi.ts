import { supabase } from '@/lib/supabase';

import { fetchAll } from './api';
import type { PaymentMode } from './types/inventory';

export type AttendanceStatus = 'present' | 'half_day' | 'absent';
export type SalaryType = 'monthly' | 'daily';

export interface Employee {
  /** Made by the page, so a person who is sent twice is saved once. */
  id: string;
  name: string;
  /** 10 digits. */
  phone: string;
  role: string;
  salary_type: SalaryType;
  /** Whole rupees, for a month or for a day. */
  rate_rupees: number;
  is_active: boolean;
}

export interface AttendanceRow {
  employee_id: string;
  /** Without a time, e.g. 2026-12-28. */
  attendance_date: string;
  status: AttendanceStatus;
}

/** Everything on a paid salary slip, as it was on that day. */
export interface SalarySlipData {
  number: string;
  name: string;
  phone: string;
  role: string;
  salary_type: SalaryType;
  rate: number;
  /** Worked for a daily wage, on leave for a monthly salary. */
  days: number;
  is_leave_paid: boolean;
  deduction: number;
  gross: number;
  advance: number;
  net: number;
}

export interface PayrollEntry {
  employee_id: string;
  /** Typed instead of counted from the attendance. */
  days: number | null;
  is_leave_paid: boolean;
  advance_rupees: number;
  payment_method: PaymentMode;
  paid_at: string | null;
  slip: SalarySlipData | null;
}

export interface DayBookRow {
  id: string;
  happened_at: string;
  title: string;
  category: string;
  is_income: boolean;
  mode: 'cash' | 'upi' | 'bank' | null;
  amount: number;
  reference: string | null;
}

/** In the order they were added, with those who left. */
export const loadEmployees = (businessId: string) =>
  fetchAll<Employee>((from, to) =>
    supabase
      .from('employees')
      .select('id, name, phone, role, salary_type, rate_rupees, is_active')
      .eq('business_id', businessId)
      .order('created_at')
      .order('id')
      .range(from, to)
  );

export async function saveEmployee(businessId: string, employee: Employee) {
  const { error } = await supabase
    .from('employees')
    .upsert({ ...employee, business_id: businessId });
  if (error) throw error;
}

/** The first day of the month after one like 2026-12. */
function nextMonth(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 10);
}

/** month is like 2026-12, here and below. */
export const loadAttendance = (businessId: string, month: string) =>
  fetchAll<AttendanceRow>((from, to) =>
    supabase
      .from('staff_attendance')
      .select('employee_id, attendance_date, status')
      .eq('business_id', businessId)
      .gte('attendance_date', `${month}-01`)
      .lt('attendance_date', nextMonth(month))
      .order('attendance_date')
      .order('employee_id')
      .range(from, to)
  );

export async function saveAttendance(date: string, rows: Record<string, AttendanceStatus>) {
  const { error } = await supabase.rpc('save_attendance', { p_date: date, p_rows: rows });
  if (error) throw error;
}

export const loadPayroll = (businessId: string, month: string) =>
  fetchAll<PayrollEntry>((from, to) =>
    supabase
      .from('payroll_entries')
      .select('employee_id, days, is_leave_paid, advance_rupees, payment_method, paid_at, slip')
      .eq('business_id', businessId)
      .eq('month', `${month}-01`)
      .order('employee_id')
      .range(from, to)
  );

const entryValues = (month: string, entry: PayrollEntry) => ({
  p_employee_id: entry.employee_id,
  p_month: `${month}-01`,
  p_days: entry.days,
  p_is_leave_paid: entry.is_leave_paid,
  p_advance: entry.advance_rupees,
  p_payment_method: entry.payment_method,
});

export async function savePayrollEntry(month: string, entry: PayrollEntry) {
  const { error } = await supabase.rpc('save_payroll_entry', entryValues(month, entry));
  if (error) throw error;
}

/** net is what the shop sees; if it is different by now, nothing is paid. */
export async function paySalary(month: string, entry: PayrollEntry, net: number) {
  const { error } = await supabase.rpc('pay_salary', {
    ...entryValues(month, entry),
    p_net: net,
  });
  if (error) throw error;
}

export async function undoSalary(employeeId: string, month: string) {
  const { error } = await supabase.rpc('undo_salary', {
    p_employee_id: employeeId,
    p_month: `${month}-01`,
  });
  if (error) throw error;
}

/** Newest first. */
export const loadDayBook = (month: string) =>
  fetchAll<DayBookRow>((from, to) =>
    supabase.rpc('get_day_book', { p_month: `${month}-01` }).range(from, to)
  );
