export const CARD = 'rounded-[14px] border border-[#E5E7EB] bg-white p-4';
export const CARD_TITLE = 'text-sm font-bold text-[#111827]';
export const HEADING = 'text-base font-bold text-[#111827]';
export const META = 'text-xs text-[#4B5563]';
export const INPUT =
  'h-11 w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-white px-3.5 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20 sm:text-[13px]';
export const PRIMARY =
  'flex h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#15803D] px-4 text-sm font-bold tabular-nums text-white transition-colors hover:bg-[#166534] disabled:cursor-not-allowed disabled:opacity-60';
export const OUTLINE =
  'flex h-11 shrink-0 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-4 text-[13px] font-semibold text-[#111827] transition-colors hover:border-[#BBF7D0] hover:bg-[#F0FDF4] disabled:opacity-60';
export const ERROR = 'text-xs font-semibold text-[#DC2626]';
export const SCROLL_BAR = '[scrollbar-color:#D1D5DB_transparent] [scrollbar-width:thin]';

/** A choice in a list, highlighted when it is the chosen one. */
export const choice = (active: boolean) =>
  active
    ? 'border-[#16A34A] bg-[#F0FDF4] ring-1 ring-[#16A34A]'
    : 'border-[#E5E7EB] bg-white hover:border-[#BBF7D0]';
