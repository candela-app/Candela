import { useEffect, useState } from 'react';
import { payloadFromSessionResult, type SessionResultData } from '@candela/shared';
import { useAuth } from '@/lib/auth-context';
import { saveSession } from '@/lib/pending-sessions';

export type SessionSaveStatus = 'idle' | 'saving' | 'saved' | 'queued' | 'failed' | 'skipped';

export function sessionSaveLabel(sessionNumber: number | null, status: SessionSaveStatus): string {
  if (sessionNumber != null) return String(sessionNumber);
  if (status === 'saving') return 'saving…';
  if (status === 'queued') return 'kept on this device, will be sent when you are back online';
  if (status === 'failed') return 'not saved';
  return '—';
}

export function useSavedSessionNumber(isOpen: boolean, data: SessionResultData | null | undefined) {
  const { session } = useAuth();
  const patientId = session?.user.role === 'patient' ? session.user.id : null;
  const [sessionNumber, setSessionNumber] = useState<number | null>(null);
  const [status, setStatus] = useState<SessionSaveStatus>('idle');

  useEffect(() => {
    if (!isOpen || !data) {
      setSessionNumber(null);
      setStatus('idle');
      return;
    }
    const payload = patientId ? payloadFromSessionResult(data) : null;
    if (!patientId || !payload) {
      setStatus('skipped');
      return;
    }
    let cancelled = false;
    setStatus('saving');
    void saveSession(patientId, { ...payload }).then((outcome) => {
      if (cancelled) return;
      setSessionNumber(outcome.status === 'saved' ? outcome.record.sessionNumber : null);
      setStatus(outcome.status);
    });
    return () => {
      cancelled = true;
    };
  }, [patientId, isOpen, data?.clientEventId, data?.recordedAt, data?.gameName, data?.durationSec, data?.correct, data?.endedBy, data?.abandoned]);

  return { sessionNumber, status };
}
