import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface DialogProps {
  title: string;
  detail: string;
  Icon: React.ComponentType<{ className?: string }>;
  /** Fading away; see useClosing. */
  leaving: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

/** The browser's own dialog: it keeps the focus inside and closes with Escape. */
export const Dialog: React.FC<DialogProps> = ({
  title,
  detail,
  Icon,
  leaving,
  onClose,
  children,
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    // The page behind stays still. Its scroll bar goes, so its room is kept and nothing jumps.
    const { style } = document.body;
    const before = { overflow: style.overflow, paddingRight: style.paddingRight };
    const bar = window.innerWidth - document.documentElement.clientWidth;
    style.overflow = 'hidden';
    if (bar > 0) style.paddingRight = `${bar}px`;
    return () => {
      Object.assign(style, before);
      dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      data-leaving={leaving}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // Pressed on the dark part around the box.
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      className="fc-dialog no-scrollbar m-auto max-h-[92dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain rounded-3xl bg-white text-slate-900 shadow-2xl"
    >
      <div className="p-5 sm:p-7">
        <div className="mb-5 flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]">
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold tracking-tight">{title}</h2>
            <p className="break-words text-[13px] text-slate-600">{detail}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
};
