import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { normalisePhone } from '@/inventory/utils/format';

import { createAccount, signIn } from '../data/account';
import { FIELD_CLASS, LABEL_CLASS, PRIMARY_BUTTON_CLASS } from './formStyles';

interface AccountModalProps {
  /** Shown under the title, for example why signing in is needed. */
  reason: string;
  onClose: () => void;
}

const MIN_PASSWORD_LENGTH = 6;

// Sign in or create a customer account. The parent closes it once the session arrives.
export function AccountModal({ reason, onClose }: AccountModalProps) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  async function handleSubmit() {
    if (saving) return;
    setProblem('');
    setNotice('');
    const digits = normalisePhone(phone);
    if (creating) {
      if (!name.trim()) return setProblem('Enter your name.');
      if (!digits) return setProblem('Enter a 10-digit phone number.');
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setProblem('Enter your email address.');
    if (!password) return setProblem('Enter your password.');
    if (creating && password.length < MIN_PASSWORD_LENGTH) {
      return setProblem(`Use a password of at least ${MIN_PASSWORD_LENGTH} characters.`);
    }
    setSaving(true);
    try {
      if (!creating) {
        await signIn(email, password);
      } else if (!(await createAccount(name.trim(), digits!, email, password))) {
        setNotice('Check your email to confirm your account, then sign in here.');
        setCreating(false);
      }
    } catch (error) {
      setProblem(errorMessage(error));
    }
    setSaving(false);
  }

  const title = creating ? 'Create your account' : 'Sign in';
  return (
    <div
      className="animate-modal-fade fixed inset-0 z-[60] flex items-end justify-center bg-[#111827]/45 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-title"
      onClick={onClose}
    >
      <form
        noValidate
        className="animate-sheet-up max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="account-title" className="font-display text-xl font-bold text-[#111827]">
              {title}
            </h2>
            <p className="mt-1 text-sm text-[#4B5563]">{reason}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] text-[#4B5563] hover:bg-[#F0FDF4] hover:text-[#15803D]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {creating && (
            <>
              <label className={LABEL_CLASS}>
                Your name
                <input
                  type="text"
                  autoComplete="name"
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={FIELD_CLASS}
                />
              </label>
              <label className={LABEL_CLASS}>
                Phone number
                <input
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={FIELD_CLASS}
                />
              </label>
            </>
          )}
          <label className={LABEL_CLASS}>
            Email
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={FIELD_CLASS}
            />
          </label>
          <label className={LABEL_CLASS}>
            Password
            <input
              type="password"
              autoComplete={creating ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={FIELD_CLASS}
            />
          </label>
        </div>

        {problem && (
          <p role="alert" className="mt-4 text-sm font-medium text-[#B91C1C]">
            {problem}
          </p>
        )}
        {notice && (
          <p role="status" className="mt-4 text-sm font-medium text-[#15803D]">
            {notice}
          </p>
        )}

        <button type="submit" disabled={saving} className={`mt-5 ${PRIMARY_BUTTON_CLASS}`}>
          {saving ? 'Please wait…' : creating ? 'Create account' : 'Sign in'}
        </button>
        <p className="mt-4 text-center text-sm text-[#4B5563]">
          {creating ? 'Already have an account?' : 'New to FreshCart?'}{' '}
          <button
            type="button"
            onClick={() => {
              setCreating(!creating);
              setProblem('');
            }}
            className="font-semibold text-[#15803D] hover:underline"
          >
            {creating ? 'Sign in instead' : 'Create an account'}
          </button>
        </p>
      </form>
    </div>
  );
}
