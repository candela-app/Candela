'use client';

import { useCallback, useEffect, useMemo } from 'react';
import useSWR, { mutate } from 'swr';
import { ApiError, api, lastChangeAt } from './api';
import { useAuth } from './auth-context';

/** Remembered answers are kept per user, in the memory of this tab only. */
type Key = readonly [userId: string, path: string];

type Answer = {
  key: Key;
  /** When it was asked for, so an answer from before a change can be recognised. */
  at: number;
  data?: unknown;
  /** The server said no. Kept in place of the older data, so that is gone from memory too. */
  refused?: ApiError;
};

const REFUSED = [401, 403, 404];
const EARLY_MS = 30_000;

const early = new Map<string, { at: number; answer: Promise<Answer> }>();

async function ask(key: Key): Promise<Answer> {
  const at = Date.now();
  try {
    const data = await api<unknown>(key[1]);
    // Something was saved meanwhile, so this may be from before it.
    return lastChangeAt() > at ? { key, at: Date.now(), data: await api<unknown>(key[1]) } : { key, at, data };
  } catch (err) {
    if (err instanceof ApiError && REFUSED.includes(err.status)) return { key, at, refused: err };
    throw err;
  }
}

function read(key: Key): Promise<Answer> {
  const id = key.join(' ');
  const started = early.get(id);
  early.delete(id);
  const usable = started && started.at > lastChangeAt() && Date.now() - started.at < EARLY_MS;
  return usable ? started.answer : ask(key);
}

/** Starts loading an address that is likely to be opened next. */
export function loadEarly(userId: string, path: string) {
  const id = `${userId} ${path}`;
  const started = early.get(id);
  if (started && started.at > lastChangeAt() && Date.now() - started.at < EARLY_MS) return;
  const answer = ask([userId, path]);
  early.set(id, { at: Date.now(), answer });
  // The page asks again and shows the message itself.
  answer.catch(() => early.delete(id));
}

/** Removes one person's data from memory. Called when they sign out or somebody else signs in. */
export function forgetLoaded(userId: string) {
  early.clear();
  void mutate((key) => Array.isArray(key) && key[0] === userId, undefined, { revalidate: false });
}

/**
 * Loads one address and remembers the answer while the tab is open: opening it again shows
 * the last answer at once and asks the server for a new one. Pass null to wait.
 * With `keepPrevious`, the answer for the address before stays until the new one is there;
 * the page has to show that it is waiting.
 */
export function useLoad<T>(
  path: string | null,
  { fallback = 'We could not load this. Please try again.', keepPrevious = false } = {},
) {
  const userId = useAuth().session?.user.id;
  const key: Key | null = userId && path ? [userId, path] : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the time this address was opened
  const openedAt = useMemo(() => Date.now(), [userId, path]);
  const { data: answer, error, isValidating, mutate: again } = useSWR<Answer, unknown>(key, read, {
    dedupingInterval: 0,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    keepPreviousData: keepPrevious,
    // `api` already repeats a request while the server wakes up.
    shouldRetryOnError: false,
  });

  const changedAt = lastChangeAt();
  // Something was saved after this was loaded and before this page opened: it may be out of date.
  const outdated = Boolean(answer && answer.at <= changedAt && changedAt <= openedAt);
  const refused = answer?.refused && (answer.at >= openedAt || !isValidating) ? answer.refused : undefined;
  const problem = refused ?? error;
  const own = Boolean(answer && key && answer.key[0] === key[0] && answer.key[1] === key[1]);
  const previous = Boolean(answer && key && answer.key[0] === key[0] && !problem);
  const data = !outdated && (own || previous) ? (answer?.data as T | undefined) : undefined;

  // The answer is from before a change, or was thrown away while it was on its way: ask once more.
  const askAgain = Boolean(key) && (own ? outdated : !answer) && !isValidating && !error;
  useEffect(() => {
    if (askAgain) void again();
  }, [askAgain, again]);

  // After a failed update SWR does not ask again when one page follows another with the same address.
  const failedBefore = Boolean(error) && !isValidating;
  useEffect(() => {
    if (failedBefore) void again();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the address is opened
  }, [userId, path]);

  const reload = useCallback(async () => {
    await again();
  }, [again]);

  return {
    data,
    /** When the shown data was loaded. */
    loadedAt: data === undefined ? null : (answer?.at ?? null),
    error: problem ? (problem instanceof Error && problem.message ? problem.message : fallback) : '',
    loading: data === undefined && (!problem || isValidating),
    updating: data !== undefined && isValidating,
    reload,
  };
}
