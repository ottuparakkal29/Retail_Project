export const CARD = 'rounded-2xl border border-slate-200 bg-white';
export const INPUT =
  'mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 transition-colors focus:border-[#15803D] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#16A34A]/15';
export const GREEN =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#15803D] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-50';
export const PLAIN =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50';
export const LABEL = 'block text-[13px] font-semibold text-slate-800';

export const count = (amount: number, one: string) => `${amount} ${one}${amount === 1 ? '' : 's'}`;
