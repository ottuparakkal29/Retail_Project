import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { joinDeliveryTeam } from '@/lib/delivery';

const LENGTH = 6;

/** Joins a shop's team with the 6-digit code from the shop. */
export function JoinForm({ onJoined }: { onJoined: (staffId: string) => Promise<void> }) {
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (code.length !== LENGTH) return setProblem('Enter the 6 digits.');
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
    <form noValidate onSubmit={handleSubmit} className="space-y-4">
      <label className="group block text-[13px] font-semibold text-stone-800">
        6-digit shop code
        {/* One real field lies over the boxes, so that pasting and screen readers work as usual. */}
        <span className="relative mt-2 block">
          <span aria-hidden="true" className="grid grid-cols-6 gap-2 sm:gap-2.5">
            {Array.from({ length: LENGTH }, (_, index) => (
              <span
                key={index}
                className={`flex h-14 items-center justify-center rounded-xl border text-2xl font-bold tabular-nums text-[#14532D] transition-[border-color,background-color,box-shadow] duration-200 sm:h-[60px] ${
                  problem
                    ? 'border-red-400 bg-red-50'
                    : code[index]
                      ? 'border-[#86EFAC] bg-[#F0FDF4]'
                      : 'border-stone-300 bg-stone-50'
                } ${
                  index === Math.min(code.length, LENGTH - 1)
                    ? 'group-focus-within:border-[#15803D] group-focus-within:bg-white group-focus-within:ring-4 group-focus-within:ring-[#16A34A]/20'
                    : ''
                }`}
              >
                {code[index] ??
                  (index === code.length && (
                    <span className="hidden h-7 w-0.5 rounded-full bg-[#15803D] group-focus-within:block motion-safe:animate-pulse" />
                  ))}
              </span>
            ))}
          </span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            aria-invalid={problem !== ''}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, '').slice(0, LENGTH));
              setProblem('');
            }}
            // The boxes have no place for a cursor in the middle, so it stays at the end.
            onSelect={(e) => {
              const { value, selectionStart, selectionEnd } = e.currentTarget;
              // Selecting everything, to type a new code over it, must keep working.
              if (selectionStart === selectionEnd && selectionEnd !== value.length)
                e.currentTarget.setSelectionRange(value.length, value.length);
            }}
            className="absolute inset-0 h-full w-full cursor-text text-base opacity-0"
          />
        </span>
      </label>
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      )}
      <button
        type="submit"
        disabled={saving}
        className="group/go flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#15803D] text-sm font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-60"
      >
        {saving ? 'Checking…' : 'Verify & Unlock Orders'}
        {!saving && (
          <ArrowRight
            className="h-4 w-4 transition-transform group-hover/go:translate-x-0.5"
            aria-hidden="true"
          />
        )}
      </button>
    </form>
  );
}
