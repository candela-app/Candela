'use client';

import {
  addPendingSession,
  isPermanentSaveFailure,
  parsePendingSessions,
  removePendingSession,
  type PendingSession,
} from '@candela/shared';
import { useEffect } from 'react';
import { ApiError, persistGameSession, type StoredGameSessionRecord } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';

const STORAGE_KEY = 'candela.pendingSessions';

function read(): PendingSession[] {
  try {
    return parsePendingSessions(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

/** False when the browser blocks storage (private mode, or full). */
function write(list: PendingSession[]): boolean {
  try {
    if (list.length === 0) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

const RETRY_EVERY_MS = 30_000;

export type SaveOutcome =
  | { status: 'saved'; record: StoredGameSessionRecord }
  | { status: 'queued' }
  | { status: 'failed' };

/** Stored on the device first, so closing the page or losing the connection cannot lose the result. */
export async function saveSession(userId: string, payload: PendingSession['payload']): Promise<SaveOutcome> {
  const stored = write(addPendingSession(read(), { userId, payload }));
  try {
    const record = await persistGameSession(payload);
    write(removePendingSession(read(), userId, payload.clientEventId));
    return { status: 'saved', record };
  } catch (err) {
    if (isPermanentSaveFailure(err instanceof ApiError ? err.status : undefined)) {
      write(removePendingSession(read(), userId, payload.clientEventId));
      return { status: 'failed' };
    }
    return { status: stored ? 'queued' : 'failed' };
  }
}

/** Sends results left from earlier, one at a time and oldest first, and stops at the first that still cannot go. */
async function sendPending(userId: string): Promise<number> {
  let sent = 0;
  for (const item of read().filter((entry) => entry.userId === userId)) {
    const outcome = await saveSession(userId, item.payload);
    if (outcome.status === 'queued') break;
    if (outcome.status === 'saved') sent += 1;
  }
  return sent;
}

export function PendingSessionsSync() {
  const { session } = useAuth();
  const { success: showSuccess } = useToast();
  const userId = session?.user.role === 'patient' ? session.user.id : null;

  useEffect(() => {
    if (!userId) return;
    let running = false;
    const run = async () => {
      if (running) return;
      running = true;
      const sent = await sendPending(userId);
      running = false;
      if (sent > 0) showSuccess(sent === 1 ? 'Your earlier result is now saved.' : `${sent} earlier results are now saved.`);
    };
    void run();
    window.addEventListener('online', run);
    // The device can be online while the server is not. With nothing waiting, this sends nothing.
    const timer = window.setInterval(run, RETRY_EVERY_MS);
    return () => {
      window.removeEventListener('online', run);
      window.clearInterval(timer);
    };
  }, [userId, showSuccess]);

  return null;
}
