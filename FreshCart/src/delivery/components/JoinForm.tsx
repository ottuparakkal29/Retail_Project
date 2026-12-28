import React, { useState } from 'react';

import { errorMessage } from '@/inventory/api';
import { joinDeliveryTeam } from '@/lib/delivery';

/** Joins a shop's team with the 6-digit code from the shop. */
export function JoinForm({ onJoined }: { onJoined: (staffId: string) => Promise<void> }) {
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (code.length !== 6) return setProblem('Enter the 6 digits.');
    setSaving(true);
    setProblem('');
    try {
      const result = await joinDeliveryTeam(code);
      if (result.success) {
        setCode('');
        await onJoined(result.staff_id!);
      } else {
        setProblem(result.message ?? 'That code is not right.');
      }
    } catch (error) {
      setProblem(errorMessage(error));
    }
    setSaving(false);
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-3">
      <label className="block text-sm font-medium text-stone-700">
        6-digit shop code
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          value={code}
          onChange={(e) => {
            setCode(e.target.value.replace(/\D/g, ''));
            setProblem('');
          }}
          className="mt-1.5 h-14 w-full rounded-xl border border-stone-300 bg-white text-center font-mono text-2xl font-semibold tracking-[0.4em] text-[#14532D] focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/20"
        />
      </label>
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      )}
      <button
        type="submit"
        disabled={saving}
        className="h-11 w-full rounded-xl bg-[#15803D] text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-60"
      >
        {saving ? 'Joining…' : 'Join shop'}
      </button>
    </form>
  );
}
