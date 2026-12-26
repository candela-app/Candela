import { describe, expect, it } from 'vitest';
import {
  MAX_PENDING_SESSIONS,
  addPendingSession,
  isPermanentSaveFailure,
  parsePendingSessions,
  removePendingSession,
  type PendingSession,
} from './pending-sessions';

const item = (userId: string, clientEventId: string): PendingSession => ({ userId, payload: { clientEventId } });

describe('pending sessions', () => {
  it('keeps one copy of each session', () => {
    const list = addPendingSession(addPendingSession([], item('a', '1')), item('a', '1'));
    expect(list).toHaveLength(1);
  });
  it("removes only that person's session", () => {
    const list = [item('a', '1'), item('b', '1'), item('a', '2')];
    expect(removePendingSession(list, 'a', '1')).toEqual([item('b', '1'), item('a', '2')]);
  });
  it('drops the oldest past the limit', () => {
    let list: PendingSession[] = [];
    for (let i = 0; i <= MAX_PENDING_SESSIONS; i += 1) list = addPendingSession(list, item('a', String(i)));
    expect(list).toHaveLength(MAX_PENDING_SESSIONS);
    expect(list[0].payload.clientEventId).toBe('1');
  });
  it('ignores damaged storage', () => {
    expect(parsePendingSessions('{oops')).toEqual([]);
    expect(parsePendingSessions('[null,{"userId":"a"},{"userId":"a","payload":{"clientEventId":"1"}}]')).toEqual([item('a', '1')]);
  });
  it('tries again unless the server refused the session itself', () => {
    expect([undefined, 401, 404, 429, 500, 503].some(isPermanentSaveFailure)).toBe(false);
    expect([400, 403, 413, 422].every(isPermanentSaveFailure)).toBe(true);
  });
});
