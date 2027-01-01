'use client';

import type { HospitalAdministrator } from '@candela/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { Loaded, messageOf } from '@/components/super-admin/Loaded';
import { Facts, Initials, Row, Rows, ScreenHeading } from '@/components/super-admin/SuperAdminUi';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { AdminDialog } from './AdminDialog';
import { AdministratorDialog } from './AdministratorDialog';
import { Badge, DANGER_BTN } from './AdminUi';
import { formatDate } from './admin-types';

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
  const [openId, setOpenId] = useState<string | null>(null);
  const open = admins.find(({ id }) => id === openId);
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
      setOpenId(null);
      await reload();
    } catch (err) {
      setError(messageOf(err, 'The administrator could not be removed. Please try again.'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <ScreenHeading
        title="Administrators"
        description="People who can manage this hospital’s doctors, Sparks and settings."
        action={
          <button type="button" aria-label="Add administrator" onClick={() => setAdding(true)} className={styles.primaryBtn}>
            <Plus aria-hidden className="size-4" />
            Add
          </button>
        }
      />
      <Rows label="Administrators">
        {admins.map((admin) => (
          <li key={admin.id}>
            <Row
              title={
                <>
                  {admin.name}
                  {admin.isYou ? <span className="font-normal text-[var(--doc-muted)]"> (you)</span> : null}
                </>
              }
              line={admin.email}
              lead={<Initials name={admin.name} />}
              end={admin.invitationPending ? <Badge tone="warning">Invited</Badge> : null}
              onOpen={() => setOpenId(admin.id)}
            />
          </li>
        ))}
      </Rows>
      {open && !removing ? (
        <AdminDialog title={open.name} busy={busyId !== null} onClose={() => setOpenId(null)}>
          <Facts
            items={[
              ['Email', open.email],
              ['Phone', open.phone || 'Not given'],
              ['Added', formatDate(open.createdAt)],
              ['Invitation', open.invitationPending ? 'Not accepted' : null],
            ]}
          />
          <div className="mt-4 space-y-2 [&>button]:min-h-[44px] [&>button]:w-full">
            {open.invitationPending && !open.isYou ? (
              <button type="button" disabled={busyId !== null} onClick={() => void sendAgain(open)} className={styles.primaryBtn}>
                {busyId ? 'Sending…' : 'Send invitation again'}
              </button>
            ) : null}
            {open.isYou ? null : (
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => {
                  setError('');
                  setRemoving(open);
                }}
                className={DANGER_BTN}
              >
                Remove
              </button>
            )}
            <button type="button" disabled={busyId !== null} onClick={() => setOpenId(null)} className={styles.secondaryBtn}>
              Close
            </button>
          </div>
        </AdminDialog>
      ) : null}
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
