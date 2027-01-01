'use client';

import type { AnnouncementItem, AnnouncementPriority, AnnouncementTargetType } from '@candela/shared';
import { Plus } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { AdminDialog } from '@/components/admin/AdminDialog';
import { formatDate } from '@/components/admin/admin-types';
import { Badge, DANGER_BTN, EmptyCard, FIELD, FilterTabs } from '@/components/admin/AdminUi';
import { SearchInput } from '@/components/common/SearchInput';
import { useStaffAccess } from '@/lib/use-staff-access';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { ApiError, api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { RecipientSelector } from './RecipientSelector';
import { Facts, Row, Rows, ScreenHeading } from './SuperAdminUi';

const PATH = '/api/super-admin/announcements';

const PRIORITIES = {
  info: { label: 'Info', short: 'Info', tone: 'primary' },
  warning: { label: 'Warning or maintenance', short: 'Warning', tone: 'warning' },
  critical: { label: 'Critical', short: 'Critical', tone: 'error' },
} as const satisfies Record<AnnouncementPriority, { label: string; short: string; tone: string }>;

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
/** With a few announcements there is nothing to search. */
const SEARCH_FROM = 5;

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

/** The names behind "Chosen hospitals" and "Chosen users". */
const chosenNames = (item: AnnouncementItem): string[] =>
  (item.targetType === 'selected_hospitals'
    ? item.targetHospitalNames
    : item.targetType === 'selected_users'
      ? item.targetUserNames
      : null) ?? [];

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
  const canManage = useStaffAccess().can('announcements', 'manage');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'off'>('all');
  const [editing, setEditing] = useState<AnnouncementItem | 'new' | null>(composeOnOpen && canManage ? 'new' : null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AnnouncementItem | null>(null);
  const [busy, setBusy] = useState(false);
  const open = announcements.find(({ id }) => id === openId);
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
      <ScreenHeading
        title="Announcements"
        description="Messages shown to hospitals, doctors, Sparks or visitors."
        action={
          canManage ? (
            <button type="button" aria-label="New announcement" onClick={() => setEditing('new')} className={styles.primaryBtn}>
              <Plus className="size-4" />
              New
            </button>
          ) : null
        }
      />
      {announcements.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {announcements.length > SEARCH_FROM ? (
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search title or message"
              className="w-full sm:w-80"
              aria-label="Search announcements"
            />
          ) : null}
          <FilterTabs
            label="Filter announcements by status"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'all', label: 'All', count: announcements.length },
              { value: 'active', label: 'Showing now', count: active },
              { value: 'off', label: 'Off', count: announcements.length - active },
            ]}
          />
        </div>
      ) : null}

      {shown.length === 0 ? (
        <EmptyCard>
          {announcements.length === 0 ? 'No announcements yet.' : 'No announcements match your search or filter.'}
        </EmptyCard>
      ) : (
        <Rows label="Announcements">
          {shown.map((item) => (
            <li key={item.id}>
              <Row
                title={item.title}
                line={`${AUDIENCES[item.targetType]} · ${formatDate(item.createdAt)} · ${item.readCount ?? 0} read`}
                end={
                  !item.isActive ? (
                    <Badge tone="neutral">Off</Badge>
                  ) : item.priority === 'info' ? null : (
                    <Badge tone={PRIORITIES[item.priority].tone}>{PRIORITIES[item.priority].short}</Badge>
                  )
                }
                onOpen={() => setOpenId(item.id)}
              />
            </li>
          ))}
        </Rows>
      )}

      {editing ? (
        <AnnouncementDialog editing={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={onChanged} />
      ) : null}

      {open && !editing && !deleting ? (
        <AdminDialog title={open.title} busy={busy} onClose={() => setOpenId(null)}>
          <p className="whitespace-pre-line break-words text-[14px] leading-[21px]">{open.content}</p>
          <div className="mt-3 border-t border-[var(--doc-border)] pt-1">
            <Facts
              items={[
                ['Now', open.isActive ? 'Showing' : 'Off'],
                ['Who sees it', chosenNames(open).join(', ') || AUDIENCES[open.targetType]],
                ['Importance', PRIORITIES[open.priority].label],
                ['Published', formatDate(open.createdAt)],
                ['Stops on', open.expiresAt && formatDate(open.expiresAt)],
                ['Read', `${open.readCount ?? 0}, closed by ${open.dismissedCount ?? 0}`],
              ]}
            />
          </div>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            {canManage ? (
              <>
                <button type="button" disabled={busy} onClick={() => setDeleting(open)} className={DANGER_BTN}>
                  Delete
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => api(`${PATH}/${open.id}/toggle-active`, { method: 'PATCH' }),
                      open.isActive ? 'Announcement turned off' : 'Announcement turned on',
                      'We could not change this announcement. Please try again.',
                    )
                  }
                  className={styles.secondaryBtn}
                >
                  {open.isActive ? 'Turn off' : 'Turn on'}
                </button>
                <button type="button" disabled={busy} onClick={() => setEditing(open)} className={styles.secondaryBtn}>
                  Edit
                </button>
              </>
            ) : null}
            <button type="button" disabled={busy} onClick={() => setOpenId(null)} className={styles.primaryBtn}>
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
