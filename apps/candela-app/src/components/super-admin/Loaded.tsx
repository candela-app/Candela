'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Skeleton } from '@/components/common/Skeleton';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { useLoad } from '@/lib/use-load';

/** Shorter waits need no message. */
const SLOW_MS = 3000;

export const messageOf = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

type LoadedProps<T> = {
  path: string;
  children: (data: T, reload: () => Promise<void>) => ReactNode;
};

/**
 * Loads one address, and shows a placeholder or a retry message until the data is there. Opening it
 * again shows the last data at once while new data loads, so the children can get data twice.
 * Use `form` where they copy the data into state: nothing can be changed until the newest data is there.
 */
export function Loaded<T>({ path, form = false, children }: LoadedProps<T> & { form?: boolean }) {
  return (
    <LoadedPart load={useLoad<T>(path, { keepPrevious: true })} form={form}>
      {children}
    </LoadedPart>
  );
}

/** The same for a page that also needs the data in another place, and so loads it itself. */
export function LoadedPart<T>({
  load,
  form = false,
  children,
}: {
  load: ReturnType<typeof useLoad<T>>;
  form?: boolean;
  children: LoadedProps<T>['children'];
}) {
  if (load.data === undefined) return load.loading ? <Placeholder /> : <Problem message={load.error} onRetry={load.reload} />;
  return (
    <>
      <OlderData load={load} />
      {form ? (
        <Locked key={load.loadedAt} when={isOlder(load)}>
          {children(load.data, load.reload)}
        </Locked>
      ) : (
        children(load.data, load.reload)
      )}
    </>
  );
}

type Load = Pick<ReturnType<typeof useLoad>, 'loadedAt' | 'updating' | 'error' | 'reload'>;

/** True until the server has confirmed the data on the page. */
export const isOlder = ({ updating, error }: Pick<Load, 'updating' | 'error'>) => updating || error !== '';

/** Keeps people from changing something that may be out of date. */
export function Locked({ when, children }: { when: boolean; children: ReactNode }) {
  // React 18 only passes `inert` on when it is a text value.
  return (
    <div className="contents" aria-busy={when} {...(when ? ({ inert: '' } as object) : {})}>
      {children}
    </div>
  );
}

/** Tells people when the data on the page is from earlier and the newest is not there yet. */
export function OlderData({ load }: { load: Load }) {
  const { loadedAt, updating, error, reload } = load;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!updating) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [updating]);
  if (loadedAt === null || !(error || (updating && slow))) return null;
  const time = new Date(loadedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--doc-muted)]">
      <p>{updating ? `Updating. This is from ${time}.` : `We could not update this page. This is from ${time}.`}</p>
      {updating ? null : (
        <button
          type="button"
          onClick={() => void reload()}
          className="cursor-pointer font-semibold text-[var(--doc-primary)] hover:underline"
        >
          Try again
        </button>
      )}
    </div>
  );
}

function Placeholder() {
  return (
    <div role="status" aria-label="Loading">
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

function Problem({ message, onRetry }: { message: string; onRetry: () => Promise<void> }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--doc-error-border)] bg-[var(--doc-error-bg)] px-4 py-3"
    >
      <p className="text-[13px] font-medium text-[var(--doc-error-text)]">{message}</p>
      <button type="button" onClick={() => void onRetry()} className={styles.secondaryBtn}>
        Try again
      </button>
    </div>
  );
}
