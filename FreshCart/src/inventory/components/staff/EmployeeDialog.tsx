import React, { useRef, useState } from 'react';
import { Check, UserPlus } from 'lucide-react';

import { errorMessage } from '../../api';
import { Employee, SalaryType, saveEmployee } from '../../staffApi';
import { normalisePhone } from '../../utils/format';
import { formatINR } from '../../utils/payroll';
import { Dialog } from '../team/Dialog';
import { useClosing } from '../team/useClosing';

const ROLES = ['Billing Counter', 'Factory Packer', 'Helper', 'Delivery', 'Store Supervisor'];

const LABEL = 'block text-xs font-semibold text-[#44403C]';
const FIELD =
  'mt-1.5 h-11 w-full rounded-xl border border-[#D6D3D1] bg-[#FAFAF9] px-3.5 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#15803D] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#15803D]/15';

interface EmployeeDialogProps {
  shopId: string;
  shopName: string;
  /** Empty to add somebody new. */
  employee?: Employee;
  onClose: () => void;
  onSaved: (employee: Employee) => void;
}

export const EmployeeDialog: React.FC<EmployeeDialogProps> = ({
  shopId,
  shopName,
  employee,
  onClose,
  onSaved,
}) => {
  const { leaving, close } = useClosing(onClose);
  // The same for every try, so a second press cannot save somebody twice.
  const [id] = useState(() => employee?.id ?? crypto.randomUUID());
  const [name, setName] = useState(employee?.name ?? '');
  const [phone, setPhone] = useState(employee?.phone ?? '');
  const [role, setRole] = useState(employee?.role ?? 'Billing Counter');
  const [salaryType, setSalaryType] = useState<SalaryType>(employee?.salary_type ?? 'monthly');
  const [rate, setRate] = useState(employee ? String(employee.rate_rupees) : '');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);
  const [problem, setProblem] = useState('');
  const isDaily = salaryType === 'daily';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    const digits = normalisePhone(phone);
    if (name.trim().length < 2) return setProblem('Enter the employee’s full name.');
    if (!digits) return setProblem('Enter a 10-digit phone number.');
    if (!(Number(rate) > 0)) return setProblem('Enter a salary of more than ₹0.');
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    const saved: Employee = {
      id,
      name: name.trim(),
      phone: digits,
      role,
      salary_type: salaryType,
      rate_rupees: Number(rate),
      is_active: true,
    };
    try {
      await saveEmployee(shopId, saved);
      onSaved(saved);
      close();
    } catch (error) {
      setProblem(errorMessage(error));
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={employee ? 'Edit Staff Rate' : 'Add Employee'}
      detail={`Set the monthly or daily pay rate for ${shopName}`}
      Icon={UserPlus}
      leaving={leaving}
      onClose={close}
    >
      <form
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        onChange={() => setProblem('')}
        className="space-y-4"
      >
        <label className={LABEL}>
          Employee Name
          <input
            type="text"
            autoComplete="off"
            maxLength={100}
            disabled={saving}
            value={name}
            placeholder="e.g., Meera S."
            onChange={(e) => setName(e.target.value)}
            className={`${FIELD} font-normal`}
          />
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className={LABEL}>
            Phone Number
            <input
              type="tel"
              autoComplete="off"
              disabled={saving}
              value={phone}
              placeholder="98470 11223"
              onChange={(e) => setPhone(e.target.value)}
              className={`${FIELD} font-mono font-normal`}
            />
          </label>
          <label className={LABEL}>
            Role
            <select
              disabled={saving}
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className={`${FIELD} font-normal`}
            >
              {[...new Set([...ROLES, role])].map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
        </div>
        <div>
          <p className={LABEL}>Salary Type</p>
          <div role="group" aria-label="Salary Type" className="mt-1.5 grid grid-cols-2 gap-2">
            {(['monthly', 'daily'] as const).map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={salaryType === type}
                disabled={saving}
                onClick={() => setSalaryType(type)}
                className={`min-h-11 rounded-xl border px-2 text-xs font-semibold transition-colors ${
                  salaryType === type
                    ? 'border-[#15803D] bg-[#F0FDF4] text-[#14532D]'
                    : 'border-[#E5E7EB] bg-white text-[#57534E] hover:bg-[#F5F5F4]'
                }`}
              >
                {type === 'monthly' ? 'Monthly Fixed (₹/mo)' : 'Daily Wage (₹/day)'}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className={LABEL}>
            {isDaily ? 'Daily Wage Rate (₹)' : 'Monthly Fixed Salary Rate (₹)'}
            <span className="relative block">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 pt-1.5 font-mono text-sm text-[#78716C]">
                ₹
              </span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                disabled={saving}
                value={rate}
                placeholder={isDaily ? '650' : '15000'}
                onChange={(e) => /^\d{0,7}$/.test(e.target.value) && setRate(e.target.value)}
                className={`${FIELD} pl-8 font-mono font-bold tabular-nums placeholder:font-normal`}
              />
            </span>
          </label>
          <p className="mt-1.5 min-h-4 text-[11px] tabular-nums text-[#166534]">
            {Number(rate) > 0 &&
              (isDaily
                ? `About ${formatINR(Number(rate) * 26)} for 26 working days`
                : `Taken off for one day of leave: ${formatINR(Number(rate) / 30)}`)}
          </p>
        </div>
        {problem && (
          <p role="alert" className="text-xs font-medium text-[#DC2626]">
            {problem}
          </p>
        )}
        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={close}
            className="h-11 rounded-xl border border-[#E5E7EB] bg-white px-4 text-xs font-semibold text-[#57534E] transition-colors hover:bg-[#F5F5F4]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[#15803D] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-60"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            {saving ? 'Saving…' : employee ? 'Save Changes' : 'Save Employee'}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
