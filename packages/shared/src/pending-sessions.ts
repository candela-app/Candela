/**
 * Finished sessions waiting to reach the server. They stay on the device until the server confirms
 * them, so a lost connection does not lose a patient's result. Sending one twice is safe: the server
 * recognises `clientEventId`.
 */
export interface PendingSession {
  userId: string;
  payload: { clientEventId: string } & Record<string, unknown>;
}

export const MAX_PENDING_SESSIONS = 50;

export function parsePendingSessions(raw: string | null): PendingSession[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter(
      (item): item is PendingSession =>
        !!item && typeof item.userId === 'string' && typeof item.payload?.clientEventId === 'string',
    );
  } catch {
    return [];
  }
}

function isSame(item: PendingSession, userId: string, clientEventId: string): boolean {
  return item.userId === userId && item.payload.clientEventId === clientEventId;
}

/** Newest last. The oldest are dropped past the limit. */
export function addPendingSession(list: PendingSession[], next: PendingSession): PendingSession[] {
  return list
    .filter((item) => !isSame(item, next.userId, next.payload.clientEventId))
    .concat(next)
    .slice(-MAX_PENDING_SESSIONS);
}

export function removePendingSession(list: PendingSession[], userId: string, clientEventId: string): PendingSession[] {
  return list.filter((item) => !isSame(item, userId, clientEventId));
}

/**
 * True when the server read the session and refused it, so sending it again cannot help.
 * No status means the request never got an answer.
 */
export function isPermanentSaveFailure(status: number | undefined): boolean {
  return status === 400 || status === 403 || status === 413 || status === 422;
}
