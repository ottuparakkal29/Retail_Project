import React from 'react';

const TONES = {
  plain: ['border-[#E5E7EB] bg-white', 'text-[#78716C]', 'text-[#1C1917]', 'text-[#78716C]'],
  paid: ['border-[#E5E7EB] bg-white', 'text-[#78716C]', 'text-[#15803D]', 'text-[#78716C]'],
  due: ['border-[#E5E7EB] bg-white', 'text-[#78716C]', 'text-[#B45309]', 'text-[#78716C]'],
  green: ['border-[#BBF7D0] bg-[#F0FDF4]', 'text-[#166534]', 'text-[#14532D]', 'text-[#166534]'],
  amber: ['border-[#FDE68A] bg-[#FFFBEB]', 'text-[#B45309]', 'text-[#92400E]', 'text-[#B45309]'],
  red: ['border-[#FECACA] bg-[#FEF2F2]', 'text-[#DC2626]', 'text-[#991B1B]', 'text-[#DC2626]'],
};

interface StatCardProps {
  label: string;
  value: string;
  detail: string;
  tone?: keyof typeof TONES;
  Icon?: React.ComponentType<{ className?: string }>;
  iconColor?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  detail,
  tone = 'plain',
  Icon,
  iconColor = 'text-[#15803D]',
}) => {
  const [box, heading, number, small] = TONES[tone];
  return (
    <div role="group" aria-label={label} className={`min-w-0 rounded-2xl border p-4 sm:p-5 ${box}`}>
      <div className={`flex items-center justify-between gap-2 text-xs font-medium ${heading}`}>
        <span>{label}</span>
        {Icon && <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />}
      </div>
      <p
        className={`mt-2 break-words font-mono text-xl font-bold tabular-nums sm:text-3xl ${number}`}
      >
        {value}
      </p>
      <p className={`mt-1 text-xs tabular-nums ${small}`}>{detail}</p>
    </div>
  );
};

export const LoadProblem: React.FC<{ what: string; problem: string; onRetry: () => void }> = ({
  what,
  problem,
  onRetry,
}) => (
  <p
    role="alert"
    className="mb-5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
  >
    {what} could not be loaded. {problem}{' '}
    <button type="button" onClick={onRetry} className="font-semibold underline">
      Try again
    </button>
  </p>
);
