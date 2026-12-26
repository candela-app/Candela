import type {
  PatientRecordSheet,
  PatientRecordSheetDetail,
  PatientRecordsOverview,
  RecordEntry,
  RecordEntryChange,
  RecordEntryInput,
  RecordLibrary,
  RecordSheet,
  RecordSheetDefinition,
} from '@candela/shared';
import { api } from '@/lib/api';

const send = <T,>(path: string, method: string, body?: unknown) =>
  api<T>(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export interface SheetDraft {
  folderId: string;
  name: string;
  description: string | null;
  definition: RecordSheetDefinition;
  visibleToPatient: boolean;
}

const ADMIN = '/api/admin/device-records';
export const adminRecords = {
  library: () => api<RecordLibrary>(ADMIN),
  createCondition: (name: string) => send(`${ADMIN}/conditions`, 'POST', { name }),
  updateCondition: (id: string, body: { name?: string; archived?: boolean }) =>
    send(`${ADMIN}/conditions/${id}`, 'PATCH', body),
  createFolder: (body: { name: string; parentId: string | null; forEveryone: boolean; conditionIds: string[] }) =>
    send(`${ADMIN}/folders`, 'POST', body),
  updateFolder: (
    id: string,
    body: { name?: string; parentId?: string | null; forEveryone?: boolean; conditionIds?: string[]; archived?: boolean },
  ) => send(`${ADMIN}/folders/${id}`, 'PATCH', body),
  createSheet: (draft: SheetDraft) => send<RecordSheet>(`${ADMIN}/sheets`, 'POST', draft),
  updateSheet: (id: string, body: Partial<SheetDraft> & { version: number; archived?: boolean }) =>
    send<RecordSheet>(`${ADMIN}/sheets/${id}`, 'PATCH', body),
};

const patientPath = (patientId: string) => `/api/doctors/me/device-records/patients/${patientId}`;
export const doctorRecords = {
  overview: (patientId: string) => api<PatientRecordsOverview>(patientPath(patientId)),
  setConditions: (patientId: string, conditions: Array<{ conditionId: string; startedOn: string | null }>) =>
    send<PatientRecordsOverview>(`${patientPath(patientId)}/conditions`, 'PUT', { conditions }),
  setFolders: (patientId: string, folderIds: string[]) =>
    send<PatientRecordsOverview>(`${patientPath(patientId)}/folders`, 'PUT', { folderIds }),
  sheet: (patientId: string, sheetId: string) =>
    api<PatientRecordSheetDetail>(`${patientPath(patientId)}/sheets/${sheetId}`),
  createSheet: (patientId: string, draft: SheetDraft) =>
    send<RecordSheet>(`${patientPath(patientId)}/sheets`, 'POST', draft),
  updateSheet: (
    patientId: string,
    sheetId: string,
    body: Partial<SheetDraft> & { version: number; archived?: boolean },
  ) => send<RecordSheet>(`${patientPath(patientId)}/sheets/${sheetId}`, 'PATCH', body),
  sheetPatients: (patientId: string, sheetId: string) =>
    api<Array<{ id: string; name: string }>>(`${patientPath(patientId)}/sheets/${sheetId}/patients`),
  createEntry: (patientId: string, sheetId: string, entry: RecordEntryInput) =>
    send<RecordEntry>(`${patientPath(patientId)}/sheets/${sheetId}/entries`, 'POST', entry),
  correctEntry: (patientId: string, entryId: string, entry: Omit<RecordEntryInput, 'id' | 'sheetVersion'>) =>
    send<RecordEntry>(`${patientPath(patientId)}/entries/${entryId}`, 'PATCH', entry),
  removeEntry: (patientId: string, entryId: string) => send(`${patientPath(patientId)}/entries/${entryId}`, 'DELETE'),
  changes: (patientId: string, entryId: string) =>
    api<RecordEntryChange[]>(`${patientPath(patientId)}/entries/${entryId}/changes`),
};

export const myRecords = {
  list: () => api<PatientRecordSheet[]>('/api/me/device-records'),
  sheet: (sheetId: string) => api<PatientRecordSheetDetail>(`/api/me/device-records/sheets/${sheetId}`),
};

/** crypto.randomUUID is missing when the site is opened over plain http on a local network. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function localToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Formats a plain calendar date without shifting it to another time zone. */
export function formatDay(date: string, withYear = true): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  });
}
