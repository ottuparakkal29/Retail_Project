import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, FileText, X, ZoomIn } from 'lucide-react';

import { useClosing } from '@/inventory/components/team/useClosing';

import { isPdf } from './businessApi';

interface Photo {
  path: string;
  label: string;
}

interface PhotoDialogProps<T extends Photo> {
  documents: T[];
  index: number;
  links: Map<string, string>;
  detail: string;
  onShow: (index: number) => void;
  onClose: () => void;
  /** At the bottom, for the photo that is shown. */
  footer?: (document: T, close: () => void) => React.ReactNode;
}

const ARROW =
  'absolute flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80';

/** A photo at full size. */
export function PhotoDialog<T extends Photo>({
  documents,
  index,
  links,
  detail,
  onShow,
  onClose,
  footer,
}: PhotoDialogProps<T>) {
  const ref = useRef<HTMLDialogElement>(null);
  const { leaving, close } = useClosing(onClose);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
      dialog.close();
    };
  }, []);

  const shown = documents[index];
  if (!shown) return null;
  const move = (step: number) => onShow((index + step + documents.length) % documents.length);
  const link = links.get(shown.path);
  return (
    <dialog
      ref={ref}
      aria-label={shown.label}
      data-leaving={leaving}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        if (documents.length < 2) return;
        if (e.key === 'ArrowLeft') move(-1);
        if (e.key === 'ArrowRight') move(1);
      }}
      onMouseDown={(e) => e.target === e.currentTarget && close()}
      className="fc-dialog no-scrollbar m-auto w-[calc(100%-2rem)] max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-[#1C1917] text-white shadow-2xl"
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
        <div className="min-w-0">
          <p className="break-words text-sm font-bold">{shown.label}</p>
          <p className="break-words text-xs text-[#A8A29E]">{detail}</p>
        </div>
        <button
          type="button"
          aria-label="Close photo"
          onClick={close}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 transition-colors hover:bg-white/20"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="relative flex h-[min(68dvh,40rem)] items-center justify-center bg-black">
        {!link ? (
          <p className="text-sm text-[#A8A29E]">Loading the photo…</p>
        ) : isPdf(shown) ? (
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-[#1C1917]"
          >
            <FileText className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
            Open the PDF
          </a>
        ) : (
          <img src={link} alt={shown.label} className="h-full w-full object-contain" />
        )}
        {documents.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous photo"
              onClick={() => move(-1)}
              className={`${ARROW} left-3`}
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              onClick={() => move(1)}
              className={`${ARROW} right-3`}
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        )}
      </div>
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-t border-white/10 px-5 py-3 text-xs text-[#D6D3D1]">
        <span>
          Photo {index + 1} of {documents.length}
        </span>
        {footer?.(shown, close)}
      </div>
    </dialog>
  );
}

/** The small picture of a document; it fills its box. */
export const DocumentImage: React.FC<{
  document: Photo;
  link?: string;
  /** Shows that it can be opened. */
  canOpen?: boolean;
}> = ({ document, link, canOpen = false }) => (
  <>
    {isPdf(document) ? (
      <span className="flex h-full w-full flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[#57534E]">
        <FileText className="h-5 w-5 text-[#15803D]" aria-hidden="true" />
        PDF
      </span>
    ) : (
      link && (
        <img
          src={link}
          alt=""
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      )
    )}
    {canOpen && (
      <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white transition-colors group-hover:bg-black/30">
        <ZoomIn
          className="h-5 w-5 opacity-0 transition-opacity group-hover:opacity-100"
          aria-hidden="true"
        />
      </span>
    )}
  </>
);
