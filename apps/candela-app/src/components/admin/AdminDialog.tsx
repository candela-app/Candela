'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

interface AdminDialogProps {
  title: string;
  description?: ReactNode;
  busy?: boolean;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}

/** Native modal dialog: the browser handles focus trapping, focus return and Escape. */
export function AdminDialog({ title, description, busy = false, wide = false, onClose, children }: AdminDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className={`m-auto max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] ${wide ? 'max-w-[720px]' : 'max-w-[460px]'} overflow-y-auto rounded-[13px] border border-[color:var(--doc-border,#e5e7eb)] bg-white p-6 text-[color:var(--doc-text,#111827)] shadow-2xl backdrop:bg-slate-900/50`}
    >
      <h2 id={titleId} className="text-balance text-[18px] font-semibold">
        {title}
      </h2>
      {description && (
        <div className="mt-2 text-pretty text-[13px] leading-relaxed text-[color:var(--doc-muted,#4b5563)]">{description}</div>
      )}
      <div className="mt-5">{children}</div>
    </dialog>
  );
}
