'use client';

import { Download, ImageDown } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { savePicture, saveReport } from '@/lib/report-pdf';
import { useToast } from '@/lib/toast-context';

/** Saves the nearest `figure` or `section` around it as a picture. */
export function SavePicture({ name, heading, label }: { name: string; heading?: string; label: string }) {
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  return (
    <button
      type="button"
      data-no-picture
      disabled={saving}
      aria-label={`Save ${label} as a picture`}
      title="Save as a picture"
      onClick={(event) => {
        const graph = event.currentTarget.closest<HTMLElement>('figure, section');
        if (!graph) return;
        setSaving(true);
        savePicture(graph, name, heading)
          .catch(() => toast.error('We could not save the picture. Please try again.'))
          .finally(() => setSaving(false));
      }}
      className="-my-1.5 ml-auto flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--doc-muted)] hover:bg-[var(--doc-surface-hover)] hover:text-[var(--doc-text)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)] disabled:opacity-50"
    >
      <ImageDown aria-hidden className="size-[17px]" />
    </button>
  );
}

/** Draws `children` out of sight at the width of a page, saves them as a PDF, and removes them again. */
export function DownloadReport({
  name,
  disabled = false,
  iconOnPhone = false,
  children,
}: {
  name: string;
  disabled?: boolean;
  /** On phones, only the icon. */
  iconOnPhone?: boolean;
  children: ReactNode;
}) {
  const [preparing, setPreparing] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const toast = useToast();

  async function start() {
    // The page must be drawn before it can be saved.
    flushSync(() => setPreparing(true));
    try {
      if (page.current) await saveReport(page.current, name);
    } catch {
      toast.error('We could not make the report. Please try again.');
    } finally {
      setPreparing(false);
    }
  }

  return (
    <>
      <button type="button" disabled={disabled || preparing} onClick={() => void start()} aria-label={iconOnPhone ? 'Download report' : undefined} aria-busy={preparing} className={`${styles.secondaryBtn} min-h-[40px] min-w-[164px] whitespace-nowrap ${iconOnPhone ? 'max-sm:size-10 max-sm:min-w-0 max-sm:!p-0' : ''}`}>
        <Download aria-hidden className="size-4" />
        <span className={iconOnPhone ? 'max-sm:hidden' : ''}>{preparing ? 'Preparing…' : 'Download report'}</span>
      </button>
      {preparing ? (
        <div aria-hidden className="pointer-events-none fixed left-[-10000px] top-0">
          <div ref={page} className="w-[760px] bg-white text-left font-normal text-[var(--doc-text)]">
            {children}
          </div>
        </div>
      ) : null}
    </>
  );
}
