import { FileSpreadsheet } from 'lucide-react';

const SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'product-trends', label: 'Product Trends' },
  // The bar has no room for this one on tablets.
  { id: 'real-profit', label: 'Real Profit', isWideOnly: true },
  { id: 'transactions', label: 'Transactions' },
  { id: 'gst-report', label: 'GST Report' },
];

interface TopNavProps {
  canExport: boolean;
  onExport: () => void;
}

// On phones the menu bar already sticks to the top, so this one scrolls away.
export function TopNav({ canExport, onExport }: TopNavProps) {
  return (
    <header className="z-30 border-b border-[#E5E7EB] bg-[#FFFFFF]/95 backdrop-blur-sm lg:sticky lg:top-0">
      <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        <span className="font-display text-lg font-bold tracking-tight text-[#14532D] whitespace-nowrap shrink-0">
          Analytics
        </span>

        <nav
          aria-label="Analytics sections"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#57534E]"
        >
          {SECTIONS.map(({ id, label, isWideOnly }) => (
            <button
              key={id}
              type="button"
              onClick={() => document.getElementById(id)?.scrollIntoView()}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#15803D] underline-offset-4 hover:underline ${isWideOnly ? 'hidden xl:block' : ''}`}
            >
              {label}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={onExport}
          disabled={!canExport}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#15803D] px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors duration-150 hover:bg-[#166534] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-80 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] focus-visible:ring-offset-2"
        >
          <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
          Export to Excel (.xlsx)
        </button>
      </div>
    </header>
  );
}
