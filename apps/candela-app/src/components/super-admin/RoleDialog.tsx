'use client';

import {
  NO_PERMISSIONS,
  STAFF_PAGES,
  STAFF_ROLE_NAME_MAX,
  type StaffLevel,
  type StaffRole,
  type StaffRoleInput,
} from '@candela/shared';
import { useState, type FormEvent } from 'react';
import { AdminDialog } from '@/components/admin/AdminDialog';
import { FIELD } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { FloatingLabelInput } from '@/components/ui/FloatingLabelInput';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { messageOf } from './Loaded';
import { TEAM_PATH } from './team';

function Switch({
  label,
  help,
  checked,
  onChange,
}: {
  label: string;
  help: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-3 text-[13px]">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-4 shrink-0 accent-[var(--doc-primary)]"
      />
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-[var(--doc-muted)]">{help}</span>
      </span>
    </label>
  );
}

/** Adds a role, or changes one. A new role starts with no access. */
export function RoleDialog({
  role,
  people,
  onClose,
  onSaved,
}: {
  role: StaffRole | null;
  /** How many employees have this role. */
  people: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const toast = useToast();
  const [input, setInput] = useState<StaffRoleInput>(() =>
    role
      ? { name: role.name, permissions: role.permissions, showContact: role.showContact, openTestApp: role.openTestApp }
      : { name: '', permissions: NO_PERMISSIONS, showContact: false, openTestApp: false },
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const change = (next: Partial<StaffRoleInput>) => setInput((current) => ({ ...current, ...next }));

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api(role ? `${TEAM_PATH}/roles/${role.id}` : `${TEAM_PATH}/roles`, {
        method: role ? 'PUT' : 'POST',
        body: JSON.stringify(input),
      });
      toast.success(role ? 'Role saved' : 'Role added');
      await onSaved();
      onClose();
    } catch (err) {
      setError(messageOf(err, 'The role could not be saved. Please try again.'));
      setSaving(false);
    }
  }

  return (
    <AdminDialog
      title={role ? `Change ${role.name}` : 'Add role'}
      description={
        people > 0
          ? `${people === 1 ? '1 employee has' : `${people} employees have`} this role. Changes count at once. Their menu changes when they reload the page.`
          : 'Choose what people with this role can open. Everything else stays closed.'
      }
      busy={saving}
      wide
      onClose={onClose}
    >
      <form onSubmit={save}>
        <FloatingLabelInput
          label="Role name"
          value={input.name}
          onChange={(name) => change({ name })}
          required
          maxLength={STAFF_ROLE_NAME_MAX}
          scale="golden"
        />
        <ul className="mt-4 divide-y divide-[var(--doc-border)]">
          {STAFF_PAGES.map(({ id, label, view, manage }) => {
            const level = input.permissions[id];
            return (
              <li key={id} className="flex items-center justify-between gap-3 py-3 text-[13px]">
                <label htmlFor={`role-${id}`} className="min-w-0 flex-1">
                  <span className="block font-semibold">{label}</span>
                  <span className="block text-[var(--doc-muted)]">
                    {view}
                    {level === 'manage' && manage ? `. ${manage}` : ''}
                  </span>
                </label>
                <select
                  id={`role-${id}`}
                  value={level}
                  onChange={(event) =>
                    change({ permissions: { ...input.permissions, [id]: event.target.value as StaffLevel } })
                  }
                  className={`${FIELD} w-[130px] shrink-0`}
                >
                  <option value="none">No access</option>
                  <option value="view">View</option>
                  {manage ? <option value="manage">Manage</option> : null}
                </select>
              </li>
            );
          })}
        </ul>
        <div className="divide-y divide-[var(--doc-border)] border-t border-[var(--doc-border)]">
          <Switch
            label="Show contact details"
            help="Phone numbers and email addresses. Needed to call Sparks."
            checked={input.showContact}
            onChange={(showContact) => change({ showContact })}
          />
          <Switch
            label="Open test app"
            help="Their own test space, with no real data. The test app is not ready yet."
            checked={input.openTestApp}
            onChange={(openTestApp) => change({ openTestApp })}
          />
        </div>
        {input.permissions.patients === 'manage' && !input.showContact ? (
          <p role="status" className="mt-2 text-[13px] text-[var(--doc-warning-text)]">
            Without contact details, people with this role cannot call Sparks or save a call.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mt-2 text-[13px] font-medium text-[var(--doc-error-text)]">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className={styles.secondaryBtn}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={styles.primaryBtn}>
            {saving ? 'Saving…' : role ? 'Save role' : 'Add role'}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
