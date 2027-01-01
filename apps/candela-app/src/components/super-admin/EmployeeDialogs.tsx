'use client';

import {
  SUPER_ADMIN_ROLE_ID,
  SUPER_ADMIN_ROLE_NAME,
  canTakeCallBacks,
  type AddEmployeeRequest,
  type Employee,
  type EmployeeInvitationResponse,
  type MakeEmployeeInactiveRequest,
  type StaffRole,
  type Team,
} from '@candela/shared';
import { useState, type FormEvent, type ReactNode } from 'react';
import { AdminDialog } from '@/components/admin/AdminDialog';
import { DANGER_BTN, FIELD } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { FloatingLabelInput } from '@/components/ui/FloatingLabelInput';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { messageOf } from './Loaded';
import { TEAM_PATH } from './team';

const SELECT = `${FIELD} mt-[5px] w-full`;
const LABEL = 'block text-[13px] font-semibold';

/** Keeps the window open with a message when something goes wrong. */
function useSaving(failed: string) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function run(action: () => Promise<void>) {
    setSaving(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(messageOf(err, failed));
      setSaving(false);
    }
  }
  return { saving, error, run };
}

function Buttons({ saving, error, onClose, children }: { saving: boolean; error: string; onClose: () => void; children: ReactNode }) {
  return (
    <>
      {error ? (
        <p role="alert" className="text-[13px] font-medium text-[var(--doc-error-text)]">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={saving} className={styles.secondaryBtn}>
          Cancel
        </button>
        {children}
      </div>
    </>
  );
}

function RoleSelect({ roles, value, onChange }: { roles: StaffRole[]; value: string; onChange: (id: string) => void }) {
  return (
    <>
      <label className={LABEL}>
        Role
        <select required value={value} onChange={(event) => onChange(event.target.value)} className={SELECT}>
          <option value="">Choose one</option>
          {roles.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
            </option>
          ))}
          <option value={SUPER_ADMIN_ROLE_ID}>{SUPER_ADMIN_ROLE_NAME}</option>
        </select>
      </label>
      {value === SUPER_ADMIN_ROLE_ID ? (
        <p role="status" className="text-[13px] text-[var(--doc-warning-text)]">
          A Super Admin can open everything, and can change the team. Only choose this for someone you fully trust.
        </p>
      ) : null}
    </>
  );
}

type DialogProps = { team: Team; onClose: () => void; onDone: () => Promise<void> };

export function AddEmployeeDialog({ team, onClose, onDone }: DialogProps) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState('');
  const { saving, error, run } = useSaving('The employee could not be added. Please try again.');

  function save(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const body: AddEmployeeRequest = { name, email, roleId };
      const { emailSent } = await api<EmployeeInvitationResponse>(`${TEAM_PATH}/employees`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (emailSent) toast.success(`We emailed ${email.trim()} a link to set their password.`);
      else toast.error('The employee was added, but the email could not be sent. Send the invitation again.');
      await onDone();
      onClose();
    });
  }

  return (
    <AdminDialog
      title="Add employee"
      description="We email them a link to set their own password. They sign in with this email address."
      busy={saving}
      onClose={onClose}
    >
      <form onSubmit={save} className="space-y-5">
        <FloatingLabelInput label="Name" value={name} onChange={setName} required maxLength={255} scale="golden" />
        <FloatingLabelInput label="Email" type="email" value={email} onChange={setEmail} required maxLength={255} scale="golden" />
        <RoleSelect roles={team.roles} value={roleId} onChange={setRoleId} />
        <Buttons saving={saving} error={error} onClose={onClose}>
          <button type="submit" disabled={saving} className={styles.primaryBtn}>
            {saving ? 'Adding…' : 'Add employee'}
          </button>
        </Buttons>
      </form>
    </AdminDialog>
  );
}

export function ChangeRoleDialog({ team, employee, onClose, onDone }: DialogProps & { employee: Employee }) {
  const toast = useToast();
  const [roleId, setRoleId] = useState(employee.roleId);
  const { saving, error, run } = useSaving('The role could not be changed. Please try again.');

  function save(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await api(`${TEAM_PATH}/employees/${employee.id}/role`, { method: 'PUT', body: JSON.stringify({ roleId }) });
      toast.success(`${employee.name}’s role was changed`);
      await onDone();
      onClose();
    });
  }

  return (
    <AdminDialog
      title={`Change ${employee.name}’s role`}
      description="It counts at once. Their menu changes when they reload the page."
      busy={saving}
      onClose={onClose}
    >
      <form onSubmit={save} className="space-y-4">
        <RoleSelect roles={team.roles} value={roleId} onChange={setRoleId} />
        <Buttons saving={saving} error={error} onClose={onClose}>
          <button type="submit" disabled={saving || roleId === employee.roleId} className={styles.primaryBtn}>
            {saving ? 'Saving…' : 'Change role'}
          </button>
        </Buttons>
      </form>
    </AdminDialog>
  );
}

export function MakeInactiveDialog({ team, employee, onClose, onDone }: DialogProps & { employee: Employee }) {
  const toast = useToast();
  const [callBacksTo, setCallBacksTo] = useState('');
  const { saving, error, run } = useSaving('This could not be changed. Please try again.');
  const waiting = employee.waitingCallBacks;
  const others = team.employees.filter((person) => person.id !== employee.id && canTakeCallBacks(person, team.roles));

  function save(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const body: MakeEmployeeInactiveRequest = callBacksTo ? { callBacksTo } : {};
      await api(`${TEAM_PATH}/employees/${employee.id}/inactive`, { method: 'POST', body: JSON.stringify(body) });
      toast.success(`${employee.name} is inactive and signed out`);
      await onDone();
      onClose();
    });
  }

  return (
    <AdminDialog
      title={`Make ${employee.name} inactive?`}
      description="They are signed out everywhere now and cannot sign in. Their saved calls and history stay, with their name. You can make them active again later."
      busy={saving}
      onClose={onClose}
    >
      <form onSubmit={save} className="space-y-4">
        {waiting > 0 ? (
          <label className={LABEL}>
            {waiting === 1 ? 'Who takes over their 1 waiting call-back?' : `Who takes over their ${waiting} waiting call-backs?`}
            <select value={callBacksTo} onChange={(event) => setCallBacksTo(event.target.value)} className={SELECT}>
              <option value="">Anyone</option>
              {others.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.isYou ? `${person.name} (you)` : person.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <Buttons saving={saving} error={error} onClose={onClose}>
          <button type="submit" disabled={saving} className={DANGER_BTN}>
            {saving ? 'Saving…' : 'Make inactive'}
          </button>
        </Buttons>
      </form>
    </AdminDialog>
  );
}

export function DeleteRoleDialog({ team, role, people, onClose, onDone }: DialogProps & { role: StaffRole; people: number }) {
  const toast = useToast();
  const [moveTo, setMoveTo] = useState('');
  const { saving, error, run } = useSaving('The role could not be deleted. Please try again.');

  function save(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await api(`${TEAM_PATH}/roles/${role.id}${people > 0 ? `?moveTo=${moveTo}` : ''}`, { method: 'DELETE' });
      toast.success(`${role.name} was deleted`);
      await onDone();
      onClose();
    });
  }

  const others = team.roles.filter(({ id }) => id !== role.id);
  return (
    <AdminDialog
      title={`Delete ${role.name}?`}
      description={
        people > 0
          ? `${people === 1 ? '1 employee has' : `${people} employees have`} this role. Choose the role they get instead.`
          : 'Nobody has this role. This cannot be undone.'
      }
      busy={saving}
      onClose={onClose}
    >
      <form onSubmit={save} className="space-y-4">
        {people > 0 ? (
          <label className={LABEL}>
            New role
            <select required value={moveTo} onChange={(event) => setMoveTo(event.target.value)} className={SELECT}>
              <option value="">{others.length > 0 ? 'Choose one' : 'Add another role first'}</option>
              {others.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <Buttons saving={saving} error={error} onClose={onClose}>
          <button type="submit" disabled={saving} className={DANGER_BTN}>
            {saving ? 'Deleting…' : 'Delete role'}
          </button>
        </Buttons>
      </form>
    </AdminDialog>
  );
}
