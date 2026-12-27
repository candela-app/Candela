import {
  addPendingSession,
  isPermanentSaveFailure,
  parsePendingSessions,
  removePendingSession,
  type PendingSession,
} from '@candela/shared/rn';
import * as FileSystem from 'expo-file-system/legacy';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { ApiError, persistGameSession, type StoredGameSessionRecord } from './api';
import { useAuth } from './auth-context';

/** A file, because secure storage holds only about 2 KB. */
const FILE = `${FileSystem.documentDirectory}pending-sessions.json`;
const RETRY_EVERY_MS = 30_000;

async function read(): Promise<PendingSession[]> {
  try {
    return parsePendingSessions(await FileSystem.readAsStringAsync(FILE));
  } catch {
    return [];
  }
}

/** One change at a time, so two results saved together cannot overwrite each other. */
let queue: Promise<unknown> = Promise.resolve();
function change(next: (list: PendingSession[]) => PendingSession[]): Promise<boolean> {
  const run = queue.then(async () => {
    try {
      const list = next(await read());
      if (list.length === 0) await FileSystem.deleteAsync(FILE, { idempotent: true });
      else await FileSystem.writeAsStringAsync(FILE, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  });
  queue = run;
  return run;
}

export type SaveOutcome =
  | { status: 'saved'; record: StoredGameSessionRecord }
  | { status: 'queued' }
  | { status: 'failed' };

/** Stored on the phone first, so closing the app or losing the connection cannot lose the result. */
export async function saveSession(userId: string, payload: PendingSession['payload']): Promise<SaveOutcome> {
  const stored = await change((list) => addPendingSession(list, { userId, payload }));
  try {
    const record = await persistGameSession(payload);
    await change((list) => removePendingSession(list, userId, payload.clientEventId));
    return { status: 'saved', record };
  } catch (err) {
    if (isPermanentSaveFailure(err instanceof ApiError ? err.status : undefined)) {
      await change((list) => removePendingSession(list, userId, payload.clientEventId));
      return { status: 'failed' };
    }
    return { status: stored ? 'queued' : 'failed' };
  }
}

/** Sends results left from earlier, oldest first, and stops at the first that still cannot go. */
async function sendPending(userId: string): Promise<void> {
  for (const item of (await read()).filter((entry) => entry.userId === userId)) {
    if ((await saveSession(userId, item.payload)).status === 'queued') return;
  }
}

/** Tries when the app opens, when it comes back to the front, and every 30 seconds while something waits. */
export function PendingSessionsSync() {
  const { session } = useAuth();
  const userId = session?.user.role === 'patient' ? session.user.id : null;

  useEffect(() => {
    if (!userId) return;
    let running = false;
    const run = async () => {
      if (running || AppState.currentState !== 'active') return;
      running = true;
      await sendPending(userId).catch(() => undefined);
      running = false;
    };
    void run();
    const timer = setInterval(run, RETRY_EVERY_MS);
    const appState = AppState.addEventListener('change', run);
    return () => {
      clearInterval(timer);
      appState.remove();
    };
  }, [userId]);

  return null;
}
