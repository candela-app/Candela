'use client';

import { useEffect } from 'react';
import { reportError } from '@/lib/report-error';

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => reportError(error), [error]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-page px-4 text-center">
      <h1 className="text-2xl font-extrabold text-shell-text">Something went wrong</h1>
      <p className="mt-2 max-w-[420px] text-sm leading-6 text-shell-muted">
        This page stopped working. Results you already finished are safe.
      </p>
      <div className="mt-6 flex gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-xl bg-shell-blue px-6 py-3 text-sm font-bold text-white hover:bg-blue-700"
        >
          Try again
        </button>
        {/* A full page load, so a broken screen is not kept in memory. */}
        <a href="/login" className="rounded-xl border border-shell-border bg-white px-6 py-3 text-sm font-bold text-shell-text">
          Go to my dashboard
        </a>
      </div>
    </main>
  );
}
