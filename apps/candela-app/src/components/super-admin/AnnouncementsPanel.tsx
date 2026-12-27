'use client';

import type { AnnouncementItem, AnnouncementPriority, AnnouncementTargetType } from '@candela/shared';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { AdminDialog } from '@/components/admin/AdminDialog';
import { formatDate } from '@/components/admin/admin-types';
import { Badge, DANGER_BTN, EmptyCard, FIELD, FilterTabs, PageHeading, TABLE_HEAD } from '@/components/admin/AdminUi';
import { SearchInput } from '@/components/common/SearchInput';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { ApiError, api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { RecipientSelector } from './RecipientSelector';

const PATH = '/api/super-admin/announcements';

const PRIORITIES = {
  info: { label: 'Info', tone: 'primary' },
  warning: { label: 'Warning or maintenance', tone: 'warning' },
  critical: { label: 'Critical', tone: 'error' },
} as const satisfies Record<AnnouncementPriority, { label: string; tone: string }>;

const AUDIENCES: Record<AnnouncementTargetType, string> = {
  homepage: 'Public homepage',
  all: 'All users',
  all_hospitals: 'All hospital admins',
  all_doctors: 'All doctors',
  all_patients: 'All Sparks',
  selected_hospitals: 'Chosen hospitals',
  selected_users: 'Chosen users',
};

const LABEL = 'block text-[13px] font-semibold';
const INPUT = `${FIELD} mt-1.5 w-full font-normal`;
const ICON_BTN =
  'flex size-9 cursor-pointer items-center justify-center rounded-[10px] text-[var(--doc-muted)] transition focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]';

const message = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

function AnnouncementDialog({
  editing,
  onClose,
  onSaved,
}: {
  editing: AnnouncementItem | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const toast = useToast();
  const [title, setTitle] = useState(editing?.title ?? '');
  const [content, setContent] = useState(editing?.content ?? '');
  const [priority, setPriority] = useState<AnnouncementPriority>(editing?.priority ?? 'info');
  const [targetType, setTargetType] = useState<AnnouncementTargetType>(editing?.targetType ?? 'all');
  const [hospitalIds, setHospitalIds] = useState<string[]>(editing?.targetHospitalIds ?? []);
  const [userIds, setUserIds] = useState<string[]>(editing?.targetUserIds ?? []);
  const [expiresAt, setExpiresAt] = useState(editing?.expiresAt?.substring(0, 10) ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      await api<AnnouncementItem>(editing ? `${PATH}/${editing.id}` : PATH, {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({
          title: title.trim(),
          content: content.trim(),
          priority,
          targetType,
          targetHospitalIds: targetType === 'selected_hospitals' ? hospitalIds : undefined,
          targetUserIds: targetType === 'selected_users' ? userIds : undefined,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        }),
      });
      await onSaved();
      toast.success(editing ? 'Announcement updated' : 'Announcement published');
      onClose();
    } catch (err) {
      setError(message(err, 'We could not save this announcement. Please try again.'));
      setSaving(false);
    }
  }

  return (
    <AdminDialog wide title={editing ? 'Edit announcement' : 'New announcement'} busy={saving} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <label className={LABEL}>
          Title
          <input required value={title} onChange={(event) => setTitle(event.target.value)} className={INPUT} />
        </label>
        <label className={LABEL}>
          Message
          <textarea
            required
            rows={4}
            value={content}
            onChange={(event) => setContent(event.target.value)}
            className={`${INPUT} py-2`}
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={LABEL}>
            Who sees it
            <select
              value={targetType}
              onChange={(event) => setTargetType(event.target.value as AnnouncementTargetType)}
              className={INPUT}
            >
              {Object.entries(AUDIENCES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className={LABEL}>
            Importance
            <select
              value={priority}
              onChange={(event) => setPriority(event.target.value as AnnouncementPriority)}
              className={INPUT}
            >
              {Object.entries(PRIORITIES).map(([value, { label }]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className={LABEL}>
            Stop showing on (optional)
            <input type="date" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} className={INPUT} />
          </label>
        </div>
        {targetType === 'selected_hospitals' ? (
          <RecipientSelector
            key="hospital"
            type="hospital"
            selectedIds={hospitalIds}
            onChange={setHospitalIds}
            placeholder="Search hospital name or code"
          />
        ) : null}
        {targetType === 'selected_users' ? (
          <RecipientSelector
            key="user"
            type="user"
            selectedIds={userIds}
            onChange={setUserIds}
            placeholder="Search name, email or role"
          />
        ) : null}
        {error ? (
          <p role="alert" className="text-[13px] text-[var(--doc-error-text)]">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className={styles.secondaryBtn}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={styles.primaryBtn}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Publish'}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}

function Audience({ item, onShow }: { item: AnnouncementItem; onShow: () => void }) {
  const chosen =
    item.targetType === 'selected_hospitals'
      ? (item.targetHospitalNames ?? item.targetHospitalIds ?? [])
      : item.targetType === 'selected_users'
        ? (item.targetUserNames ?? item.targetUserIds ?? [])
        : null;
  if (!chosen) return <>{AUDIENCES[item.targetType]}</>;
  return (
    <button
      type="button"
      onClick={onShow}
      className="cursor-pointer text-left font-semibold text-[var(--doc-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
    >
      {AUDIENCES[item.targetType]} ({chosen.length})
    </button>
  );
}

export function AnnouncementsPanel({
  announcements,
  composeOnOpen,
  onChanged,
}: {
  announcements: AnnouncementItem[];
  composeOnOpen: boolean;
  onChanged: () => Promise<void>;
}) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'off'>('all');
  const [editing, setEditing] = useState<AnnouncementItem | 'new' | null>(composeOnOpen ? 'new' : null);
  const [viewing, setViewing] = useState<AnnouncementItem | null>(null);
  const [deleting, setDeleting] = useState<AnnouncementItem | null>(null);
  const [busy, setBusy] = useState(false);
  const active = announcements.filter((item) => item.isActive).length;
  const query = search.trim().toLowerCase();
  const shown = announcements.filter(
    (item) =>
      (status === 'all' || (status === 'active') === item.isActive) &&
      (!query ||
        [item.title, item.content, PRIORITIES[item.priority].label, AUDIENCES[item.targetType]].some((text) =>
          text.toLowerCase().includes(query),
        )),
  );

  async function run(action: () => Promise<unknown>, done: string, failed: string) {
    setBusy(true);
    try {
      await action();
      await onChanged();
      toast.success(done);
    } catch (err) {
      toast.error(message(err, failed));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeading
        title="Announcements"
        description="Messages shown to hospitals, doctors, Sparks or visitors."
        action={
          <button type="button" onClick={() => setEditing('new')} className={styles.primaryBtn}>
            <Plus className="size-4" />
            New announcement
          </button>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search title or message"
          className="w-full sm:w-80"
          aria-label="Search announcements"
        />
        <FilterTabs
          label="Filter announcements by status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: 'All', count: announcements.length },
            { value: 'active', label: 'Active', count: active },
            { value: 'off', label: 'Off', count: announcements.length - active },
          ]}
        />
      </div>

      {shown.length === 0 ? (
        <EmptyCard>
          {announcements.length === 0 ? 'No announcements yet.' : 'No announcements match your search or filter.'}
        </EmptyCard>
      ) : (
        <div className={`${styles.card} overflow-x-auto`}>
          <table className={`w-full sm:min-w-[860px] text-left text-[13px] ${styles.phoneRows}`}>
            <thead className={TABLE_HEAD}>
              <tr>
                {['Announcement', 'Who sees it', 'Status', 'Read', 'Published'].map((heading) => (
                  <th key={heading} scope="col" className="px-5 py-3 font-semibold">
                    {heading}
                  </th>
                ))}
                <th scope="col" className="px-5 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--doc-border)]">
              {shown.map((item) => (
                <tr key={item.id} className="align-top transition-colors hover:bg-[var(--doc-surface-subtle)]">
                  <td className="max-w-[320px] px-5 py-3.5">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-semibold" title={item.title}>
                        {item.title}
                      </span>
                      <Badge tone={PRIORITIES[item.priority].tone}>{PRIORITIES[item.priority].label}</Badge>
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-[12px] text-[var(--doc-muted)]">{item.content}</span>
                  </td>
                  <td data-label="Who sees it" className="px-5 py-3.5">
                    <Audience item={item} onShow={() => setViewing(item)} />
                  </td>
                  <td data-label="Status" className="px-5 py-3.5">
                    <Badge tone={item.isActive ? 'success' : 'neutral'}>{item.isActive ? 'Active' : 'Off'}</Badge>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => api(`${PATH}/${item.id}/toggle-active`, { method: 'PATCH' }),
                          item.isActive ? 'Announcement turned off' : 'Announcement turned on',
                          'We could not change this announcement. Please try again.',
                        )
                      }
                      className="mt-1 block cursor-pointer text-[12px] font-semibold text-[var(--doc-primary)] hover:underline max-sm:ml-auto disabled:opacity-60"
                    >
                      {item.isActive ? 'Turn off' : 'Turn on'}
                    </button>
                  </td>
                  <td data-label="Read" className="whitespace-nowrap px-5 py-3.5 tabular-nums">
                    {item.readCount ?? 0} read
                    <span className="block text-[12px] text-[var(--doc-muted)]">{item.dismissedCount ?? 0} closed</span>
                  </td>
                  <td data-label="Published" className="whitespace-nowrap px-5 py-3.5">
                    {formatDate(item.createdAt)}
                    {item.expiresAt ? (
                      <span className="block text-[12px] text-[var(--doc-muted)]">Until {formatDate(item.expiresAt)}</span>
                    ) : null}
                  </td>
                  <td className="px-5 py-2.5">
                    <span className="flex justify-end">
                      <button
                        type="button"
                        aria-label={`Edit ${item.title}`}
                        onClick={() => setEditing(item)}
                        className={`${ICON_BTN} hover:bg-[var(--doc-primary-soft)] hover:text-[var(--doc-primary)]`}
                      >
                        <Pencil className="size-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${item.title}`}
                        onClick={() => setDeleting(item)}
                        className={`${ICON_BTN} hover:bg-[var(--doc-error-bg)] hover:text-[var(--doc-error-text)]`}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing ? (
        <AnnouncementDialog editing={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={onChanged} />
      ) : null}

      {viewing ? (
        <AdminDialog title={AUDIENCES[viewing.targetType]} description={viewing.title} onClose={() => setViewing(null)}>
          <ul className="max-h-64 space-y-1.5 overflow-y-auto text-[13px]">
            {((viewing.targetType === 'selected_hospitals' ? viewing.targetHospitalNames : viewing.targetUserNames) ?? []).map(
              (name, index) => (
                <li key={index}>{name}</li>
              ),
            )}
          </ul>
          <div className="mt-5 flex justify-end">
            <button type="button" onClick={() => setViewing(null)} className={styles.secondaryBtn}>
              Close
            </button>
          </div>
        </AdminDialog>
      ) : null}

      {deleting ? (
        <AdminDialog
          title="Delete this announcement?"
          description={`“${deleting.title}” will be removed for everyone. This cannot be undone.`}
          busy={busy}
          onClose={() => setDeleting(null)}
        >
          <div className="flex justify-end gap-2">
            <button type="button" disabled={busy} onClick={() => setDeleting(null)} className={styles.secondaryBtn}>
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(
                  () => api(`${PATH}/${deleting.id}`, { method: 'DELETE' }),
                  'Announcement deleted',
                  'We could not delete this announcement. Please try again.',
                ).then(() => setDeleting(null))
              }
              className={DANGER_BTN}
            >
              {busy ? 'Deleting…' : 'Delete'}
            </button>
          </div>
        </AdminDialog>
      ) : null}
    </>
  );
}
