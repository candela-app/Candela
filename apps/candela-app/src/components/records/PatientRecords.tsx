'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Copy, FileText, Folder, FolderPlus, Pencil, Plus } from 'lucide-react';
import {
  formatRecordValue,
  recordFieldName,
  recordFolderPath,
  recordOverdueDays,
  type PatientRecordSheet,
  type PatientRecordSheetDetail,
  type PatientRecordsOverview,
  type RecordEntry,
  type RecordEntryChange,
  type RecordSheet,
} from '@candela/shared';
import { AdminDialog } from '@/components/admin/AdminDialog';
import dash from '@/components/doctor/DoctorDashboard.module.css';
import { useToast } from '@/lib/toast-context';
import { EntryForm, type EntryValues } from './EntryForm';
import { DialogButtons } from './LibraryManager';
import { SheetEditor, folderLabel } from './SheetEditor';
import { SheetResults } from './SheetResults';
import { doctorRecords, formatDay, localToday, newId } from './records-api';
import styles from './records.module.css';

const messageOf = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** Doctor view of one patient's device records. Mount with key={patientId}. */
export function PatientRecords({ patientId, patientName }: { patientId: string; patientName: string }) {
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  const sheetId = params.get('sheet');
  const entering = params.get('entry') === 'new';
  const [overview, setOverview] = useState<PatientRecordsOverview | null>(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<'conditions' | 'folders' | null>(null);
  const [editor, setEditor] = useState<{ sheet?: RecordSheet; asCopy?: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      setOverview(await doctorRecords.overview(patientId));
      setError('');
    } catch (err) {
      setError(messageOf(err, 'Could not load device records.'));
    }
  }, [patientId]);
  useEffect(() => {
    void load();
  }, [load]);

  const open = (sheet: string | null, entry = false, patient = patientId) =>
    router.push(`/doctor/patients/${patient}?view=devices${sheet ? `&sheet=${sheet}` : ''}${entry ? '&entry=new' : ''}`);

  if (error) {
    return (
      <div role="alert" className={`${dash.card} flex flex-wrap items-center justify-between gap-3 p-5`}>
        <p className="text-[13px] text-[var(--doc-error-text)]">{error}</p>
        <button type="button" onClick={() => void load()} className={dash.secondaryBtn}>Retry</button>
      </div>
    );
  }
  if (!overview) return <p className={`${dash.card} p-8 text-center text-[13px] text-[var(--doc-muted)]`}>Loading…</p>;

  if (editor && overview.visibleFolderIds.length > 0) {
    const editing = editor.sheet && !editor.asCopy ? editor.sheet : null;
    const start = editor.sheet && overview.visibleFolderIds.includes(editor.sheet.folderId) ? editor.sheet.folderId : null;
    return (
      <SheetEditor
        key={editor.sheet?.id ?? 'new'}
        sheet={editor.sheet}
        asCopy={editor.asCopy}
        folderId={start ?? overview.visibleFolderIds[0]}
        folders={overview.folders}
        allowedFolderIds={overview.visibleFolderIds}
        notice={
          editing
            ? 'Changes apply for all your patients using this sheet. Saved results keep their values and units.'
            : 'Only you can use this sheet. You can reuse it for all your patients who have this folder.'
        }
        onCancel={() => setEditor(null)}
        onSave={async (draft) => {
          const saved = editing
            ? await doctorRecords.updateSheet(patientId, editing.id, { ...draft, version: editing.version })
            : await doctorRecords.createSheet(patientId, draft);
          toast.success(`${draft.name} was saved.`);
          await load();
          setEditor(null);
          open(saved.id);
        }}
      />
    );
  }

  if (sheetId) {
    return (
      <SheetView
        key={sheetId}
        patientId={patientId}
        patientName={patientName}
        sheetId={sheetId}
        entering={entering}
        canCopy={overview.visibleFolderIds.length > 0}
        onOpen={open}
        onEdit={(sheet, asCopy) => setEditor({ sheet, asCopy })}
        onChanged={() => void load()}
      />
    );
  }

  const chosen = overview.patientConditions.map((item) => ({
    ...item,
    name: overview.conditions.find((condition) => condition.id === item.conditionId)?.name ?? '',
  }));
  const today = localToday();
  const roots = overview.visibleFolderIds.filter((id) => {
    const parent = overview.folders.find((folder) => folder.id === id)?.parentId;
    return !parent || !overview.visibleFolderIds.includes(parent);
  });
  const past = overview.sheets.filter((sheet) => sheet.past);

  const sheetRow = (sheet: PatientRecordSheet) => {
    const overdue = sheet.past ? null : recordOverdueDays(sheet.lastTestedOn, sheet.definition.expectedEveryDays, today);
    return (
      <li key={sheet.id} className="flex items-center gap-2 py-1">
        <button
          type="button"
          onClick={() => open(sheet.id)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-[10px] px-2 py-2 text-left hover:bg-[var(--doc-surface-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
        >
          <FileText aria-hidden className="size-[18px] shrink-0 text-[var(--doc-muted)]" />
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-semibold">{sheet.name}</span>
            <span className="block text-[12px] text-[var(--doc-muted)]">
              {sheet.entryCount === 0
                ? 'No results yet'
                : `${sheet.entryCount} ${sheet.entryCount === 1 ? 'result' : 'results'}${sheet.lastTestedOn ? `, last on ${formatDay(sheet.lastTestedOn)}` : ''}`}
              {sheet.canEdit ? ' · Only you' : ''}
              {overdue !== null ? ' · ' : ''}
              {overdue !== null && (
                <span className="font-semibold text-[var(--doc-warning-text)]">
                  {overdue === 0 ? 'Test due today' : `Test due ${overdue} ${overdue === 1 ? 'day' : 'days'} ago`}
                </span>
              )}
            </span>
          </span>
        </button>
        {sheet.canEnter && (
          <button type="button" onClick={() => open(sheet.id, true)} aria-label={`Add result to ${sheet.name}`} className={dash.secondaryBtn}>
            <Plus className="size-4" /> <span className="hidden sm:inline">Add result</span>
          </button>
        )}
      </li>
    );
  };

  const folderBlock = (folderId: string, top: boolean): React.ReactNode => {
    const sheets = overview.sheets.filter((sheet) => !sheet.past && sheet.folderId === folderId);
    const children = overview.folders.filter((folder) => folder.parentId === folderId && overview.visibleFolderIds.includes(folder.id));
    return (
      <li key={folderId} className={top ? `${dash.card} p-4 sm:p-5` : 'mt-2'}>
        <p className="flex items-center gap-2 text-[14px] font-semibold">
          <Folder aria-hidden className="size-[18px] shrink-0 text-[var(--doc-primary)]" />
          {top ? folderLabel(overview.folders, folderId) : overview.folders.find((folder) => folder.id === folderId)?.name}
        </p>
        <div className="ml-2 border-l border-[var(--doc-border)] pl-3">
          <ul>{sheets.map(sheetRow)}</ul>
          <ul>{children.map((folder) => folderBlock(folder.id, false))}</ul>
          {sheets.length + children.length === 0 && <p className="py-2 text-[13px] text-[var(--doc-muted)]">No sheets in this folder yet.</p>}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[21px] font-semibold">Device records</h2>
          <p className="text-[13px] text-[var(--doc-muted)]">Results from the hospital&apos;s own equipment.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setDialog('folders')} className={dash.secondaryBtn}>
            <FolderPlus className="size-4" /> Add folder
          </button>
          <button
            type="button"
            disabled={overview.visibleFolderIds.length === 0}
            title={overview.visibleFolderIds.length === 0 ? 'Choose a condition or add a folder first' : undefined}
            onClick={() => setEditor({})}
            className={dash.primaryBtn}
          >
            <Plus className="size-4" /> New sheet
          </button>
        </div>
      </div>

      <section className={`${dash.card} flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5`}>
        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold text-[var(--doc-muted)]">Conditions</h3>
          {chosen.length === 0 ? (
            <p className="text-[14px]">None chosen. Choose one to see its folders.</p>
          ) : (
            <ul className="mt-1 flex flex-wrap gap-2">
              {chosen.map((item) => (
                <li key={item.conditionId} className="rounded-full bg-[var(--doc-primary-soft)] px-3 py-1 text-[13px] font-medium text-[var(--doc-primary)]">
                  {item.name}
                  {item.startedOn ? ` · since ${formatDay(item.startedOn)}` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="button" onClick={() => setDialog('conditions')} className={dash.secondaryBtn}>
          <Pencil className="size-4" /> {chosen.length ? 'Change' : 'Choose'}
        </button>
      </section>

      {roots.length === 0 ? (
        <p className="rounded-[13px] border border-dashed border-[var(--doc-border-strong)] bg-white p-8 text-center text-[13px] text-[var(--doc-muted)]">
          {overview.folders.length === 0
            ? 'Your hospital has no folders yet. Ask your hospital admin to set them up under Device records.'
            : 'No folders for this patient yet. Choose a condition, or add a folder.'}
        </p>
      ) : (
        <ul className="space-y-4">{roots.map((id) => folderBlock(id, true))}</ul>
      )}

      {past.length > 0 && (
        <section className={`${dash.card} p-4 sm:p-5`}>
          <h3 className="text-[14px] font-semibold">Past records</h3>
          <p className="text-[12px] text-[var(--doc-muted)]">Saved on sheets that no longer apply to this patient. You can read them, but not add to them.</p>
          <ul className="mt-1">{past.map(sheetRow)}</ul>
        </section>
      )}

      {dialog === 'conditions' && (
        <ConditionsDialog
          overview={overview}
          onClose={() => setDialog(null)}
          onSave={async (conditions) => {
            setOverview(await doctorRecords.setConditions(patientId, conditions));
            setDialog(null);
            toast.success('Conditions saved.');
          }}
        />
      )}
      {dialog === 'folders' && (
        <FoldersDialog
          overview={overview}
          onClose={() => setDialog(null)}
          onSave={async (folderIds) => {
            setOverview(await doctorRecords.setFolders(patientId, folderIds));
            setDialog(null);
            toast.success('Folders saved.');
          }}
        />
      )}
    </div>
  );
}

function useDialogSave(work: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(messageOf(err, 'Could not save.'));
      setBusy(false);
    }
  };
  return { busy, error, submit };
}

function ConditionsDialog({
  overview,
  onClose,
  onSave,
}: {
  overview: PatientRecordsOverview;
  onClose: () => void;
  onSave: (conditions: Array<{ conditionId: string; startedOn: string | null }>) => Promise<void>;
}) {
  const [chosen, setChosen] = useState(overview.patientConditions);
  const { busy, error, submit } = useDialogSave(() => onSave(chosen));
  const options = overview.conditions.filter(
    (condition) => !condition.archived || overview.patientConditions.some((item) => item.conditionId === condition.id),
  );
  return (
    <AdminDialog title="Patient's conditions" description="Folders for these conditions are shown. Saved results are never removed." busy={busy} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {options.length === 0 && <p className="text-[13px]">Your hospital admin has not added any conditions yet.</p>}
        {options.map((condition) => {
          const item = chosen.find((entry) => entry.conditionId === condition.id);
          return (
            <div key={condition.id} className="space-y-2">
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={Boolean(item)}
                  onChange={(event) =>
                    setChosen(
                      event.target.checked
                        ? [...chosen, { conditionId: condition.id, startedOn: null }]
                        : chosen.filter((entry) => entry.conditionId !== condition.id),
                    )
                  }
                />
                {condition.name}
              </label>
              {item && (
                <label className="block pl-6">
                  <span className={styles.label}>Started on (optional)</span>
                  <input
                    type="date"
                    max={localToday()}
                    value={item.startedOn ?? ''}
                    onChange={(event) =>
                      setChosen(chosen.map((entry) => (entry === item ? { ...entry, startedOn: event.target.value || null } : entry)))
                    }
                    className={styles.input}
                  />
                </label>
              )}
            </div>
          );
        })}
        {error && <p role="alert" className="text-[13px] font-medium text-[var(--doc-error-text)]">{error}</p>}
        <DialogButtons busy={busy} label="Save" onCancel={onClose} />
      </form>
    </AdminDialog>
  );
}

function FoldersDialog({
  overview,
  onClose,
  onSave,
}: {
  overview: PatientRecordsOverview;
  onClose: () => void;
  onSave: (folderIds: string[]) => Promise<void>;
}) {
  const [chosen, setChosen] = useState(overview.extraFolderIds);
  const { busy, error, submit } = useDialogSave(() => onSave(chosen));
  const options = overview.folders
    .filter((folder) => overview.extraFolderIds.includes(folder.id) || !overview.visibleFolderIds.includes(folder.id))
    .filter((folder) => !recordFolderPath(overview.folders, folder.id).some((item) => item.archived))
    .map((folder) => ({ id: folder.id, label: folderLabel(overview.folders, folder.id) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <AdminDialog
      title="Add folders for this patient"
      description="For a patient who needs a folder outside their conditions. Other patients are not affected."
      busy={busy}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        {options.length === 0 && <p className="text-[13px]">This patient already has every folder.</p>}
        <div className="grid gap-2">
          {options.map((option) => (
            <label key={option.id} className={styles.check}>
              <input
                type="checkbox"
                checked={chosen.includes(option.id)}
                onChange={(event) =>
                  setChosen(event.target.checked ? [...chosen, option.id] : chosen.filter((id) => id !== option.id))
                }
              />
              {option.label}
            </label>
          ))}
        </div>
        {error && <p role="alert" className="text-[13px] font-medium text-[var(--doc-error-text)]">{error}</p>}
        <DialogButtons busy={busy} label="Save" onCancel={onClose} />
      </form>
    </AdminDialog>
  );
}

function SheetView({
  patientId,
  patientName,
  sheetId,
  entering,
  canCopy,
  onOpen,
  onEdit,
  onChanged,
}: {
  patientId: string;
  patientName: string;
  sheetId: string;
  entering: boolean;
  canCopy: boolean;
  onOpen: (sheet: string | null, entry?: boolean, patient?: string) => void;
  onEdit: (sheet: RecordSheet, asCopy: boolean) => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [detail, setDetail] = useState<PatientRecordSheetDetail | null>(null);
  const [patients, setPatients] = useState<Array<{ id: string; name: string }>>([]);
  const [error, setError] = useState('');
  const [correcting, setCorrecting] = useState<RecordEntry | null>(null);
  const [removing, setRemoving] = useState<RecordEntry | null>(null);
  const [changes, setChanges] = useState<RecordEntryChange[] | null>(null);
  const [busy, setBusy] = useState(false);
  /** Kept for retries of one form, so a repeated save cannot add a second result. */
  const entryId = useRef(newId());

  const load = useCallback(async () => {
    try {
      setDetail(await doctorRecords.sheet(patientId, sheetId));
      setError('');
    } catch (err) {
      setError(messageOf(err, 'Could not load this sheet.'));
    }
  }, [patientId, sheetId]);
  useEffect(() => {
    void load();
    doctorRecords.sheetPatients(patientId, sheetId).then(setPatients, () => setPatients([]));
  }, [load, patientId, sheetId]);

  if (!detail) {
    return (
      <div className={`${dash.card} space-y-3 p-6 text-center text-[13px]`}>
        <p role={error ? 'alert' : undefined}>{error || 'Loading…'}</p>
        {error && <button type="button" onClick={() => onOpen(null)} className={dash.secondaryBtn}>Back to device records</button>}
      </div>
    );
  }
  const { sheet, entries } = detail;
  const at = patients.findIndex((patient) => patient.id === patientId);
  const nextPatient = at >= 0 ? patients[at + 1] ?? null : null;

  async function saveNew(values: EntryValues, thenNext: boolean) {
    await doctorRecords.createEntry(patientId, sheetId, { id: entryId.current, sheetVersion: sheet.version, ...values });
    entryId.current = newId();
    toast.success(`Saved for ${patientName}.`);
    if (thenNext && nextPatient) {
      onOpen(sheetId, true, nextPatient.id);
      return;
    }
    await load();
    onChanged();
    onOpen(sheetId);
  }

  async function saveCorrection(values: EntryValues) {
    if (!correcting) return;
    await doctorRecords.correctEntry(patientId, correcting.id, values);
    toast.success('Result corrected. The old value is kept in its history.');
    setCorrecting(null);
    await load();
    onChanged();
  }

  async function onRemove() {
    if (!removing) return;
    setBusy(true);
    try {
      await doctorRecords.removeEntry(patientId, removing.id);
      setRemoving(null);
      toast.success('Result removed.');
      await load();
      onChanged();
    } catch (err) {
      toast.error(messageOf(err, 'Could not remove the result.'));
    } finally {
      setBusy(false);
    }
  }

  const showForm = correcting || (entering && sheet.canEnter);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <button type="button" onClick={() => onOpen(null)} aria-label="Back to device records" className={styles.iconBtn}>
            <ArrowLeft className="size-[18px]" />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-[21px] font-semibold">{sheet.name}</h2>
            {sheet.description && <p className="text-[13px] text-[var(--doc-muted)]">{sheet.description}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {patients.length > 1 && (
            <select
              aria-label="Open this sheet for another patient"
              value={at >= 0 ? patientId : ''}
              onChange={(event) => onOpen(sheetId, entering, event.target.value)}
              className={`${styles.input} !w-auto max-w-[210px]`}
            >
              {at < 0 && <option value="">{patientName}</option>}
              {patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.name}</option>)}
            </select>
          )}
          {sheet.canEdit && !sheet.past ? (
            <button type="button" onClick={() => onEdit(sheet, false)} className={dash.secondaryBtn}><Pencil className="size-4" /> Edit sheet</button>
          ) : (
            canCopy && (
              <button type="button" onClick={() => onEdit(sheet, true)} className={dash.secondaryBtn}><Copy className="size-4" /> Make my own copy</button>
            )
          )}
          {sheet.canEnter && !showForm && (
            <button type="button" onClick={() => onOpen(sheetId, true)} className={dash.primaryBtn}><Plus className="size-4" /> Add result</button>
          )}
        </div>
      </div>
      {sheet.past && (
        <p className="rounded-[10px] border border-[var(--doc-border)] bg-white px-4 py-3 text-[13px] text-[var(--doc-muted)]">
          This is a past record. You can read it, but not add to it.
        </p>
      )}

      {correcting ? (
        <EntryForm
          key={correcting.id}
          patientName={patientName}
          sheetName={sheet.name}
          fields={correcting.fields}
          entry={correcting}
          history={entries}
          onSave={saveCorrection}
          onCancel={() => setCorrecting(null)}
        />
      ) : showForm ? (
        <EntryForm
          key={`new-${sheet.version}`}
          patientName={patientName}
          sheetName={sheet.name}
          fields={sheet.definition.fields}
          history={entries}
          nextPatient={nextPatient}
          onSave={saveNew}
          onCancel={() => onOpen(sheetId)}
        />
      ) : null}

      <SheetResults
        definition={sheet.definition}
        entries={entries}
        showNotes
        rowActions={(entry) => (
          <span className="flex items-center gap-3">
            {entry.corrected && (
              <button
                type="button"
                className={styles.linkBtn}
                onClick={() =>
                  doctorRecords.changes(patientId, entry.id).then(setChanges, (err) => toast.error(messageOf(err, 'Could not load the history.')))
                }
              >
                History
              </button>
            )}
            {sheet.canCorrect && (
              <>
                <button type="button" className={styles.linkBtn} onClick={() => { setCorrecting(entry); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                  Correct
                </button>
                <button type="button" className={`${styles.linkBtn} !text-[var(--doc-error-text)]`} onClick={() => setRemoving(entry)}>
                  Remove
                </button>
              </>
            )}
          </span>
        )}
      />

      {removing && (
        <AdminDialog
          title="Remove this result?"
          description={`The result from ${formatDay(removing.testedOn)} will no longer show for ${patientName} or on graphs. A copy stays saved, but you cannot bring it back from here.`}
          busy={busy}
          onClose={() => setRemoving(null)}
        >
          <div className="flex justify-end gap-2">
            <button type="button" disabled={busy} onClick={() => setRemoving(null)} className={dash.secondaryBtn}>Keep it</button>
            <button type="button" disabled={busy} onClick={() => void onRemove()} className={`${dash.secondaryBtn} !border-[var(--doc-error-border)] !text-[var(--doc-error-text)]`}>
              {busy ? 'Removing…' : 'Remove result'}
            </button>
          </div>
        </AdminDialog>
      )}
      {changes && (
        <AdminDialog title="Change history" onClose={() => setChanges(null)}>
          <ul className="space-y-3 text-[13px]">
            {changes.map((change) => (
              <li key={change.id} className="rounded-[10px] border border-[var(--doc-border)] p-3">
                <p className="font-semibold">
                  {change.changedByName ?? 'A former doctor'}, {new Date(change.changedAt).toLocaleString('en-GB')}
                </p>
                <p className="mt-1 text-[var(--doc-muted)]">Before this change ({formatDay(change.previous.testedOn)}):</p>
                <PreviousValues change={change} />
              </li>
            ))}
          </ul>
          <div className="mt-4 flex justify-end">
            <button type="button" onClick={() => setChanges(null)} className={dash.secondaryBtn}>Close</button>
          </div>
        </AdminDialog>
      )}
    </div>
  );
}

function PreviousValues({ change }: { change: RecordEntryChange }) {
  const { fields, values, status, notes } = change.previous;
  return (
    <ul className="mt-1">
      {status !== 'completed' && <li>{status === 'missed' ? 'Missed' : 'Not completed'}</li>}
      {fields
        .filter((field) => values[field.id] !== undefined)
        .map((field) => (
          <li key={field.id}>{recordFieldName(field)}: {formatRecordValue(field, values[field.id])}</li>
        ))}
      {notes && <li>Notes: {notes}</li>}
    </ul>
  );
}
