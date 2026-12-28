import React, { useRef, useState } from 'react';
import { Wallet } from 'lucide-react';

import { errorMessage } from '../../api';
import { deleteExpense, Expense } from '../../expensesApi';
import { formatRupees } from '../../utils/format';
import { formatBillDate } from '../purchases/PurchaseDialog';
import { Dialog } from '../team/Dialog';
import { PLAIN } from '../team/styles';
import { useClosing } from '../team/useClosing';
import { ExpenseForm } from './ExpenseForm';

interface ExpenseDialogProps {
  shopId: string;
  expense: Expense;
  onClose: () => void;
  onSaved: (expense: Expense) => void;
  onDeleted: (expense: Expense) => void;
  /** Fills a new expense in with the same details. */
  onAddAgain: (expense: Expense) => void;
}

export const ExpenseDialog: React.FC<ExpenseDialogProps> = ({
  shopId,
  expense,
  onClose,
  onSaved,
  onDeleted,
  onAddAgain,
}) => {
  const { leaving, close } = useClosing(onClose);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [problem, setProblem] = useState('');

  const handleDelete = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setProblem('');
    try {
      await deleteExpense(expense.id);
      onDeleted(expense);
      close();
    } catch (error) {
      setProblem(errorMessage(error));
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={expense.category}
      detail={`${formatRupees(expense.amount_rupees)} · ${formatBillDate(expense.expense_date)}`}
      Icon={Wallet}
      leaving={leaving}
      onClose={close}
    >
      {confirming ? (
        <div>
          <p className="text-[13px] text-slate-700">
            Delete this expense? It is taken out of your real profit too.
          </p>
          {problem && (
            <p role="alert" className="mt-3 text-[13px] text-red-700">
              {problem}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDelete()}
              className="inline-flex h-11 flex-1 items-center justify-center whitespace-nowrap rounded-xl bg-red-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-800 disabled:opacity-50"
            >
              {busy ? 'Deleting…' : 'Yes, delete it'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(false)}
              className={`${PLAIN} flex-1`}
            >
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <ExpenseForm
          shopId={shopId}
          id={expense.id}
          start={expense}
          onSaved={(saved) => {
            onSaved(saved);
            close();
          }}
        >
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                onAddAgain(expense);
                close();
              }}
              className={`${PLAIN} flex-1`}
            >
              Add again for today
            </button>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className={`${PLAIN} flex-1 hover:border-red-300 hover:text-red-700`}
            >
              Delete
            </button>
          </div>
        </ExpenseForm>
      )}
    </Dialog>
  );
};
