import React, { useState } from 'react';

import { supabase } from '@/lib/supabase';

import { errorMessage } from '../api';

const INPUT_CLASS =
  'mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15';

interface SignInViewProps {
  title?: string;
  detail?: string;
  /** Shows a link to the page where a new shop signs up. */
  newAccountUrl?: string;
}

export const SignInView: React.FC<SignInViewProps> = ({
  title = 'Shop sign in',
  detail = 'Use your business account to manage your inventory.',
  newAccountUrl,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError('');
    // On success App receives the new session and replaces this screen.
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (signInError) setError(errorMessage(signInError));
    setSubmitting(false);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 space-y-4"
    >
      <div>
        <p className="font-display text-xl font-bold tracking-tight">
          Fresh<span className="text-emerald-600">Cart</span>
        </p>
        <h1 className="mt-4 text-xl font-bold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-slate-600">{detail}</p>
      </div>
      <label className="block text-xs font-medium text-slate-700">
        Email
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={INPUT_CLASS}
        />
      </label>
      <label className="block text-xs font-medium text-slate-700">
        Password
        <input
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={INPUT_CLASS}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-md bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 transition-colors disabled:opacity-60"
      >
        {submitting ? 'Signing in…' : 'Sign in'}
      </button>
      {newAccountUrl && (
        <p className="text-center text-sm text-slate-600">
          New shop?{' '}
          <a href={newAccountUrl} className="font-semibold text-[#15803D] hover:underline">
            Register your shop
          </a>
        </p>
      )}
    </form>
  );
};
