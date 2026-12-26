'use client';

import type { HospitalAdministrator } from '@candela/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { Loaded, messageOf } from '@/components/super-admin/Loaded';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { AdminDialog } from './AdminDialog';
import { AdministratorDialog } from './AdministratorDialog';
import { Badge, DANGER_BTN, PageHeading } from './AdminUi';
import { formatDate, initials } from './admin-types';

const PATH = '/api/admin/administrators';

export function AdminAdministrators() {
  return (
    <Loaded<HospitalAdministrator[]> path={PATH}>
      {(admins, reload) => <Administrators admins={admins} reload={reload} />}
    </Loaded>
  );
}

function Administrators({ admins, reload }: { admins: HospitalAdministrator[]; reload: () => Promise<void> }) {
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<HospitalAdministrator | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function sendAgain(admin: HospitalAdministrator) {
    setBusyId(admin.id);
    try {
      const { emailSent } = await api<{ emailSent: boolean }>(`${PATH}/${admin.id}/invitations/resend`, { method: 'POST' });
      if (emailSent) toast.success(`Invitation sent to ${admin.email}. Earlier links no longer work.`);
      else toast.error('The email could not be sent. Please try again later.');
    } catch (err) {
      toast.error(messageOf(err, 'The invitation could not be sent.'));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(admin: HospitalAdministrator) {
    setBusyId(admin.id);
    setError('');
    try {
      await api(`${PATH}/${admin.id}`, { method: 'DELETE' });
      toast.success(`${admin.name} is no longer an administrator.`);
      setRemoving(null);
      await reload();
    } catch (err) {
      setError(messageOf(err, 'The administrator could not be removed. Please try again.'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PageHeading
        title="Administrators"
        description="People who can manage this hospital’s doctors, patients and settings."
        action={
          <button type="button" onClick={() => setAdding(true)} className={styles.primaryBtn}>
            <Plus className="size-4" />
            Add administrator
          </button>
        }
      />
      <ul className={`${styles.card} divide-y divide-[var(--doc-border)] px-4 sm:px-5`}>
        {admins.map((admin) => (
          <li key={admin.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--doc-primary-soft)] text-[12px] font-semibold text-[var(--doc-primary)]"
              >
                {initials(admin.name)}
              </span>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold">
                  {admin.name}
                  {admin.isYou ? <Badge tone="primary">You</Badge> : null}
                  {admin.invitationPending ? <Badge tone="warning">Invitation not accepted</Badge> : null}
                </p>
                <p className="break-words text-[12px] text-[var(--doc-muted)]">
                  {admin.email} · {admin.phone || 'No phone'} · Added {formatDate(admin.createdAt)}
                </p>
              </div>
            </div>
            {admin.isYou ? null : (
              <div className="flex flex-wrap gap-2">
                {admin.invitationPending ? (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void sendAgain(admin)}
                    aria-label={`Send the invitation to ${admin.name} again`}
                    className={styles.secondaryBtn}
                  >
                    {busyId === admin.id ? 'Sending…' : 'Send again'}
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => {
                    setError('');
                    setRemoving(admin);
                  }}
                  aria-label={`Remove ${admin.name}`}
                  className={DANGER_BTN}
                >
                  Remove
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {admins.length === 1 ? (
        <p className="text-[13px] text-[var(--doc-muted)]">
          Only one person can manage this hospital. Add a second administrator, so someone can help if they lose access.
        </p>
      ) : null}

      {adding ? <AdministratorDialog path={PATH} onClose={() => setAdding(false)} onAdded={reload} /> : null}
      {removing ? (
        <AdminDialog
          title={`Remove ${removing.name}?`}
          description="They are signed out at once and lose access to this hospital. Nothing they did is deleted, and you can add them again later."
          busy={busyId !== null}
          onClose={() => setRemoving(null)}
        >
          {error ? (
            <p role="alert" className="mb-4 text-[13px] font-medium text-[var(--doc-error-text)]">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <button type="button" disabled={busyId !== null} onClick={() => setRemoving(null)} className={styles.secondaryBtn}>
              Cancel
            </button>
            <button type="button" disabled={busyId !== null} onClick={() => void remove(removing)} className={DANGER_BTN}>
              {busyId ? 'Removing…' : 'Remove administrator'}
            </button>
          </div>
        </AdminDialog>
      ) : null}
    </>
  );
}
