'use client';

import { useCallback, useMemo, useState } from 'react';
import { Archive, ArchiveRestore, ChevronRight, Copy, FileText, Folder, FolderPlus, Pencil, Plus } from 'lucide-react';
import { recordFolderPath, type RecordFolder, type RecordLibrary, type RecordSheet } from '@candela/shared';
import { AdminDialog } from '@/components/admin/AdminDialog';
import { SearchToggle } from '@/components/common/SearchToggle';
import dash from '@/components/doctor/DoctorDashboard.module.css';
import { OlderData, isOlder } from '@/components/super-admin/Loaded';
import { useToast } from '@/lib/toast-context';
import { useLoad } from '@/lib/use-load';
import { SheetEditor, folderLabel } from './SheetEditor';
import { adminRecords } from './records-api';
import styles from './records.module.css';

const messageOf = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** Hospital admin: conditions, folders and shared sheets. Holds no patient results. */
export function LibraryManager() {
  const toast = useToast();
  const libraryLoad = useLoad<RecordLibrary>(adminRecords.libraryPath, { fallback: 'Could not load the library.' });
  const { data: library, loading, reload: load } = libraryLoad;
  const [current, setCurrent] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [folderDialog, setFolderDialog] = useState<RecordFolder | 'new' | null>(null);
  const [conditionDialog, setConditionDialog] = useState<{ id: string; name: string } | null>(null);
  const [conditionsOpen, setConditionsOpen] = useState<boolean | null>(null);
  const [newCondition, setNewCondition] = useState('');
  const [editor, setEditor] = useState<{ sheet?: RecordSheet; asCopy?: boolean } | null>(null);

  const isArchived = useCallback(
    (folderId: string) => Boolean(library && recordFolderPath(library.folders, folderId).some((folder) => folder.archived)),
    [library],
  );
  const openFolderIds = useMemo(
    () =>
      (library?.folders ?? [])
        .filter((folder) => !isArchived(folder.id))
        .sort((a, b) => folderLabel(library!.folders, a.id).localeCompare(folderLabel(library!.folders, b.id)))
        .map((folder) => folder.id),
    [library, isArchived],
  );

  async function run(work: () => Promise<unknown>, success: string): Promise<boolean> {
    setBusy(true);
    try {
      await work();
      toast.success(success);
      await load();
      return true;
    } catch (err) {
      toast.error(messageOf(err, 'Could not save.'));
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!library) {
    return !loading ? (
      <div role="alert" className={`${dash.card} flex flex-wrap items-center justify-between gap-3 p-5`}>
        <p className="text-[13px] text-[var(--doc-error-text)]">{libraryLoad.error}</p>
        <button type="button" onClick={() => void load()} className={dash.secondaryBtn}>Retry</button>
      </div>
    ) : (
      <p className={`${dash.card} p-8 text-center text-[13px] text-[var(--doc-muted)]`}>Loading…</p>
    );
  }

  if (editor) {
    return (
      <SheetEditor
        key={editor.sheet?.id ?? 'new'}
        sheet={editor.sheet}
        asCopy={editor.asCopy}
        folderId={editor.sheet?.folderId ?? current ?? openFolderIds[0]}
        folders={library.folders}
        allowedFolderIds={openFolderIds}
        notice={
          editor.sheet && !editor.asCopy
            ? 'Changes apply for every Spark using this sheet. Saved results keep their values and units.'
            : 'Every doctor in your hospital can use this sheet.'
        }
        onCancel={() => setEditor(null)}
        onSave={async (draft) => {
          if (editor.sheet && !editor.asCopy) {
            await adminRecords.updateSheet(editor.sheet.id, { ...draft, version: editor.sheet.version });
          } else {
            await adminRecords.createSheet(draft);
          }
          setEditor(null);
          setCurrent(draft.folderId);
          toast.success(`${draft.name} was saved.`);
          await load();
        }}
      />
    );
  }

  // Editing a folder saves its whole list of conditions, so it may only start from the newest one.
  const older = isOlder(libraryLoad);
  const query = search.trim().toLowerCase();
  const shownConditions = library.conditions.filter((condition) => showArchived || !condition.archived);
  const hasArchived = [...library.folders, ...library.sheets, ...library.conditions].some((item) => item.archived);
  const isEmpty = library.folders.length === 0;
  const conditionNames = new Map(library.conditions.map((condition) => [condition.id, condition.name]));
  const folders = library.folders.filter(
    (folder) =>
      (query ? folder.name.toLowerCase().includes(query) : folder.parentId === current) && (showArchived || !isArchived(folder.id)),
  );
  const sheets = library.sheets.filter(
    (sheet) =>
      (query ? sheet.name.toLowerCase().includes(query) : sheet.folderId === current) &&
      (showArchived || (!sheet.archived && !isArchived(sheet.folderId))),
  );
  const path = current ? recordFolderPath(library.folders, current).reverse() : [];
  const currentClosed = current !== null && isArchived(current);

  const audience = (folder: RecordFolder) => {
    if (folder.parentId) return 'Same as its top folder';
    if (folder.forEveryone) return 'Every Spark';
    const names = folder.conditionIds.map((id) => conditionNames.get(id)).filter(Boolean);
    return names.length ? names.join(', ') : 'No condition chosen';
  };

  return (
    <div className="space-y-5">
      <OlderData load={libraryLoad} />
      <section className={dash.card}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--doc-border)] p-4 sm:px-5">
          <div className="relative flex min-h-[40px] items-center justify-between gap-3 max-sm:w-full">
            <h2 className="text-[16px] font-semibold">Folders</h2>
            {isEmpty ? null : (
              <SearchToggle value={search} onChange={setSearch} label="Search folders and sheets" placeholder="Folder or sheet" />
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={currentClosed} onClick={() => setFolderDialog('new')} className={dash.secondaryBtn}>
              <FolderPlus className="size-4" /> New folder
            </button>
            {isEmpty ? null : (
            <button
              type="button"
              disabled={openFolderIds.length === 0 || currentClosed}
              title={openFolderIds.length === 0 ? 'Create a folder first' : undefined}
              onClick={() => setEditor({})}
              className={dash.primaryBtn}
            >
              <Plus className="size-4" /> New sheet
            </button>
            )}
          </div>
        </div>

        {!query && !isEmpty && (
          <nav aria-label="Folder path" className="flex flex-wrap items-center gap-1 px-4 pt-3 text-[13px] sm:px-5">
            <button type="button" onClick={() => setCurrent(null)} aria-current={current === null ? 'page' : undefined} className={styles.linkBtn}>
              All folders
            </button>
            {path.map((folder) => (
              <span key={folder.id} className="flex items-center gap-1">
                <ChevronRight aria-hidden className="size-3.5 text-[var(--doc-muted-soft)]" />
                <button type="button" onClick={() => setCurrent(folder.id)} aria-current={folder.id === current ? 'page' : undefined} className={styles.linkBtn}>
                  {folder.name}
                </button>
              </span>
            ))}
          </nav>
        )}

        {folders.length + sheets.length === 0 ? (
          <p className="p-10 text-center text-[13px] text-[var(--doc-muted)]">
            {query
              ? 'Nothing matches your search.'
              : current
                ? 'This folder is empty. Add a sheet or another folder.'
                : 'No folders yet. Create one to get started.'}
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--doc-border)]">
            {folders.map((folder) => (
              <li key={folder.id} className={`flex items-center gap-2 px-4 py-3 sm:px-5 ${isArchived(folder.id) ? 'opacity-60' : ''}`}>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setCurrent(folder.id);
                  }}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
                >
                  <Folder aria-hidden className="size-5 shrink-0 text-[var(--doc-primary)]" />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold">
                      {query ? folderLabel(library.folders, folder.id) : folder.name}
                      {folder.archived && ' (archived)'}
                    </span>
                    <span className="block truncate text-[12px] text-[var(--doc-muted)]">{audience(folder)}</span>
                  </span>
                </button>
                <button type="button" aria-label={`Edit folder ${folder.name}`} disabled={older} onClick={() => setFolderDialog(folder)} className={styles.iconBtn}>
                  <Pencil className="size-4" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`${folder.archived ? 'Restore' : 'Archive'} folder ${folder.name}`}
                  title={folder.archived ? 'Restore' : 'Archive. Saved results stay available.'}
                  onClick={() =>
                    void run(
                      () => adminRecords.updateFolder(folder.id, { archived: !folder.archived }),
                      folder.archived ? 'Folder restored.' : 'Folder archived.',
                    )
                  }
                  className={styles.iconBtn}
                >
                  {folder.archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
                </button>
              </li>
            ))}
            {sheets.map((sheet) => (
              <li key={sheet.id} className={`flex items-center gap-2 px-4 py-3 sm:px-5 ${sheet.archived || isArchived(sheet.folderId) ? 'opacity-60' : ''}`}>
                <button
                  type="button"
                  disabled={isArchived(sheet.folderId)}
                  onClick={() => setEditor({ sheet })}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
                >
                  <FileText aria-hidden className="size-5 shrink-0 text-[var(--doc-muted)]" />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold">
                      {sheet.name}
                      {sheet.archived && ' (archived)'}
                    </span>
                    <span className="block truncate text-[12px] text-[var(--doc-muted)]">
                      {query ? `${folderLabel(library.folders, sheet.folderId)} · ` : ''}
                      {sheet.definition.fields.length} {sheet.definition.fields.length === 1 ? 'field' : 'fields'},{' '}
                      {sheet.definition.graphs.length} {sheet.definition.graphs.length === 1 ? 'graph' : 'graphs'}
                      {sheet.visibleToPatient ? ' · Shown to Sparks' : ''}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isArchived(sheet.folderId)}
                  aria-label={`Duplicate ${sheet.name}`}
                  title="Duplicate"
                  onClick={() => setEditor({ sheet, asCopy: true })}
                  className={styles.iconBtn}
                >
                  <Copy className="size-4" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`${sheet.archived ? 'Restore' : 'Archive'} ${sheet.name}`}
                  title={sheet.archived ? 'Restore' : 'Archive. Saved results stay available.'}
                  onClick={() =>
                    void run(
                      () => adminRecords.updateSheet(sheet.id, { version: sheet.version, archived: !sheet.archived }),
                      sheet.archived ? 'Sheet restored.' : 'Sheet archived.',
                    )
                  }
                  className={styles.iconBtn}
                >
                  {sheet.archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
                </button>
              </li>
            ))}
          </ul>
        )}
        {hasArchived ? (
        <div className="border-t border-[var(--doc-border)] px-4 py-3 sm:px-5">
          <label className={styles.check}>
            <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
            Show archived items
          </label>
        </div>
        ) : null}
      </section>

      <details
        className={`${dash.card} group`}
        open={conditionsOpen ?? shownConditions.length === 0}
        onToggle={(event) => setConditionsOpen(event.currentTarget.open)}
      >
        <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 rounded-xl px-4 text-[14px] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)] sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="font-semibold">Conditions</span>
          <span className="flex-1 tabular-nums text-[var(--doc-muted)]">{shownConditions.length}</span>
          <ChevronRight aria-hidden className="size-[18px] text-[var(--doc-muted)] transition-transform group-open:rotate-90" />
        </summary>
        <div className="px-4 pb-4 sm:px-5 sm:pb-5">
        <p className=" text-[13px] text-[var(--doc-muted)]">
          Doctors choose a Spark&apos;s conditions. That decides which folders they see.
        </p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {shownConditions.map((condition) => (
              <li
                key={condition.id}
                className={`flex items-center gap-1 rounded-full border border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] py-0.5 pl-3 pr-1 text-[13px] ${condition.archived ? 'opacity-60' : ''}`}
              >
                {condition.name}
                <button type="button" aria-label={`Rename ${condition.name}`} onClick={() => setConditionDialog(condition)} className={styles.iconBtn}>
                  <Pencil className="size-3.5" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`${condition.archived ? 'Restore' : 'Archive'} ${condition.name}`}
                  title={condition.archived ? 'Restore' : 'Archive. Sparks who have it keep it.'}
                  onClick={() =>
                    void run(
                      () => adminRecords.updateCondition(condition.id, { archived: !condition.archived }),
                      condition.archived ? 'Condition restored.' : 'Condition archived.',
                    )
                  }
                  className={styles.iconBtn}
                >
                  {condition.archived ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}
                </button>
              </li>
            ))}
        </ul>
        <form
          className="mt-3 flex max-w-[420px] gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => adminRecords.createCondition(newCondition.trim()), 'Condition added.').then((ok) => ok && setNewCondition(''));
          }}
        >
          <input
            aria-label="New condition name"
            placeholder="New condition"
            required
            maxLength={80}
            value={newCondition}
            onChange={(event) => setNewCondition(event.target.value)}
            className={styles.input}
          />
          <button type="submit" disabled={busy || !newCondition.trim()} className={dash.secondaryBtn}>Add</button>
        </form>
        </div>
      </details>

      {folderDialog && (
        <FolderDialog
          folder={folderDialog === 'new' ? null : folderDialog}
          parentId={folderDialog === 'new' ? current : folderDialog.parentId}
          library={library}
          openFolderIds={openFolderIds}
          busy={busy}
          onClose={() => setFolderDialog(null)}
          onSave={async (body) => {
            const ok = await run(
              () => (folderDialog === 'new' ? adminRecords.createFolder(body) : adminRecords.updateFolder(folderDialog.id, body)),
              'Folder saved.',
            );
            if (ok) setFolderDialog(null);
          }}
        />
      )}
      {conditionDialog && (
        <AdminDialog title="Rename condition" busy={busy} onClose={() => setConditionDialog(null)}>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void run(
                () => adminRecords.updateCondition(conditionDialog.id, { name: conditionDialog.name.trim() }),
                'Condition renamed.',
              ).then((ok) => ok && setConditionDialog(null));
            }}
          >
            <input
              aria-label="Condition name"
              required
              maxLength={80}
              value={conditionDialog.name}
              onChange={(event) => setConditionDialog({ ...conditionDialog, name: event.target.value })}
              className={styles.input}
            />
            <DialogButtons busy={busy} label="Save" onCancel={() => setConditionDialog(null)} />
          </form>
        </AdminDialog>
      )}
    </div>
  );
}

export function DialogButtons({ busy, label, onCancel }: { busy: boolean; label: string; onCancel: () => void }) {
  return (
    <div className="flex justify-end gap-2">
      <button type="button" disabled={busy} onClick={onCancel} className={dash.secondaryBtn}>Cancel</button>
      <button type="submit" disabled={busy} className={dash.primaryBtn}>{busy ? 'Saving…' : label}</button>
    </div>
  );
}

function FolderDialog({
  folder,
  parentId,
  library,
  openFolderIds,
  busy,
  onClose,
  onSave,
}: {
  folder: RecordFolder | null;
  parentId: string | null;
  library: RecordLibrary;
  openFolderIds: string[];
  busy: boolean;
  onClose: () => void;
  onSave: (body: { name: string; parentId: string | null; forEveryone: boolean; conditionIds: string[] }) => Promise<void>;
}) {
  const [name, setName] = useState(folder?.name ?? '');
  const [parent, setParent] = useState(parentId ?? '');
  const [everyone, setEveryone] = useState(folder?.forEveryone ?? false);
  const [conditionIds, setConditionIds] = useState(folder?.conditionIds ?? []);
  const parents = openFolderIds.filter(
    (id) => !folder || !recordFolderPath(library.folders, id).some((item) => item.id === folder.id),
  );
  // An archived parent stays selectable so saving a rename does not move the folder.
  if (parent && !parents.includes(parent)) parents.push(parent);
  const conditions = library.conditions.filter((condition) => !condition.archived || conditionIds.includes(condition.id));

  return (
    <AdminDialog title={folder ? 'Edit folder' : 'New folder'} busy={busy} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void onSave({ name: name.trim(), parentId: parent || null, forEveryone: everyone, conditionIds });
        }}
      >
        <label className="block">
          <span className={styles.label}>Folder name</span>
          <input required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} className={styles.input} />
        </label>
        <label className="block">
          <span className={styles.label}>Inside</span>
          <select value={parent} onChange={(event) => setParent(event.target.value)} className={styles.input}>
            <option value="">Top level</option>
            {parents.map((id) => (
              <option key={id} value={id}>{folderLabel(library.folders, id)}</option>
            ))}
          </select>
        </label>
        {parent ? (
          <p className="text-[13px] text-[var(--doc-muted)]">It shows for the same Sparks as its top folder.</p>
        ) : (
          <fieldset className="space-y-2">
            <legend className={styles.label}>Show it for</legend>
            <label className={styles.check}>
              <input type="checkbox" checked={everyone} onChange={(event) => setEveryone(event.target.checked)} />
              Every Spark
            </label>
            {!everyone && (
              <div className="grid gap-2 pl-6">
                {conditions.map((condition) => (
                  <label key={condition.id} className={styles.check}>
                    <input
                      type="checkbox"
                      checked={conditionIds.includes(condition.id)}
                      onChange={(event) =>
                        setConditionIds(
                          event.target.checked ? [...conditionIds, condition.id] : conditionIds.filter((id) => id !== condition.id),
                        )
                      }
                    />
                    {condition.name}
                  </label>
                ))}
                {conditions.length === 0 && <p className="text-[13px] text-[var(--doc-muted)]">Add a condition first, or show it for every Spark.</p>}
              </div>
            )}
          </fieldset>
        )}
        <DialogButtons busy={busy} label="Save folder" onCancel={onClose} />
      </form>
    </AdminDialog>
  );
}
