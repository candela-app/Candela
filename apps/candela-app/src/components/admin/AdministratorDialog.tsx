'use client';

import type { AddAdministratorRequest, AddAdministratorResponse } from '@candela/shared';
import { useState, type FormEvent } from 'react';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { messageOf } from '@/components/super-admin/Loaded';
import { FloatingLabelInput } from '@/components/ui/FloatingLabelInput';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { AdminDialog } from './AdminDialog';

/** Adds an administrator to a hospital, from the hospital itself or by Super Admin. */
export function AdministratorDialog({
  path,
  onClose,
  onAdded,
}: {
  path: string;
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const body: AddAdministratorRequest = { name, phone, email };
      const added = await api<AddAdministratorResponse>(path, { method: 'POST', body: JSON.stringify(body) });
      if (!added.invitation) toast.success(`${added.email} is an administrator again, and can sign in with their password.`);
      else if (added.invitation.emailSent) toast.success(`We emailed ${added.email} a link to set their password.`);
      else toast.error('The administrator was added, but the email could not be sent. Send the invitation again.');
      await onAdded();
      onClose();
    } catch (err) {
      setError(messageOf(err, 'The administrator could not be added. Please try again.'));
      setSaving(false);
    }
  }

  return (
    <AdminDialog
      title="Add administrator"
      description="They can see all doctors and patients of this hospital, and add or remove administrators. Only add someone you trust. We email them a link to set their own password."
      busy={saving}
      onClose={onClose}
    >
      <form onSubmit={save} className="space-y-5">
        <FloatingLabelInput label="Name" value={name} onChange={setName} required scale="golden" />
        <FloatingLabelInput label="Phone" type="tel" value={phone} onChange={setPhone} required scale="golden" />
        <FloatingLabelInput label="Email" type="email" value={email} onChange={setEmail} required scale="golden" />
        {error ? (
          <p role="alert" className="text-[13px] font-medium text-[var(--doc-error-text)]">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className={styles.secondaryBtn}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={styles.primaryBtn}>
            {saving ? 'Adding…' : 'Add administrator'}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
