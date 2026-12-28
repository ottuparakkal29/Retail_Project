import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/** A code that has not been used yet, with a message to send to the person. */
export const JoinCode: React.FC<{ code: string }> = ({ code }) => {
  const [copied, setCopied] = useState<boolean | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        `Join my shop on FreshCart: open ${window.location.origin}/delivery, sign in and enter the code ${code}`
      );
      setCopied(true);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5">
      <div>
        <p className="text-xs text-[#166534]">Join code</p>
        <p
          aria-label={`Code ${code}`}
          className="font-mono text-xl font-bold tracking-[0.18em] text-[#14532D]"
        >
          {code}
        </p>
      </div>
      <button
        type="button"
        onClick={() => void copy()}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#BBF7D0] bg-white px-3 text-[13px] font-semibold text-[#14532D] hover:bg-[#DCFCE7]"
      >
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {copied ? 'Copied' : 'Copy message'}
      </button>
      {copied === false && (
        <p role="alert" className="w-full text-xs text-red-700">
          It could not be copied. Read the code to them.
        </p>
      )}
    </div>
  );
};
