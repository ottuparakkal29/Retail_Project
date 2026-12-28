import React, { useRef, useState } from 'react';
import { UserMinus } from 'lucide-react';

import { errorMessage } from '../../api';
import { Employee, saveEmployee } from '../../staffApi';
import { Dialog } from '../team/Dialog';
import { PLAIN } from '../team/styles';
import { useClosing } from '../team/useClosing';

interface RemoveEmployeeDialogProps {
  shopId: string;
  employee: Employee;
  onClose: () => void;
  onRemoved: () => void;
}

export const RemoveEmployeeDialog: React.FC<RemoveEmployeeDialogProps> = ({
  shopId,
  employee,
  onClose,
  onRemoved,
}) => {
  const { leaving, close } = useClosing(onClose);
  const [busy, setBusy] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const busyRef = useRef(false);
  const [problem, setProblem] = useState('');

  const handleRemove = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setProblem('');
    try {
      await saveEmployee(shopId, { ...employee, is_active: false });
      onRemoved();
      close();
    } catch (error) {
      setProblem(errorMessage(error));
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={`Remove ${employee.name}?`}
      detail={employee.role}
      Icon={UserMinus}
      leaving={leaving}
      onClose={close}
    >
      <p className="text-[13px] text-slate-700">
        They leave your staff list, attendance and salary sheet. Salaries you already paid them stay
        in your accounts. If you still owe them a salary, pay it first.
      </p>
      {problem && (
        <p role="alert" className="mt-3 text-[13px] text-red-700">
          {problem}
        </p>
      )}
      <div className="mt-5 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleRemove()}
          className="h-11 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-800 disabled:opacity-60"
        >
          {busy ? 'Removing…' : 'Remove'}
        </button>
        <button type="button" disabled={busy} onClick={close} className={PLAIN}>
          Go back
        </button>
      </div>
    </Dialog>
  );
};
