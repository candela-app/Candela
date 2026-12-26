'use client';

import { ArrowLeft } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PageHeading } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { superAdminPath } from '@/components/super-admin/sections';
import { useToast } from '@/lib/toast-context';
import { ApiError, api } from '@/lib/api';
import type { CreateOrganizationResponse } from '@candela/shared';
import { FloatingLabelInput } from '@/components/ui/FloatingLabelInput';
import Link from 'next/link';

export default function AddOrganizationPage() {
  const router = useRouter();
  const toast = useToast();

  const [orgName, setOrgName] = useState('');
  const [orgCode, setOrgCode] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);

    try {
      const newOrg = await api<CreateOrganizationResponse>('/api/super-admin/organizations', {
        method: 'POST',
        body: JSON.stringify({
          name: orgName.trim(),
          code: orgCode.trim(),
          contactEmail: adminEmail.trim(),
          adminName: adminName.trim(),
          adminPhone: adminPhone.trim() || undefined,
        }),
      });

      if (newOrg.invitation?.emailSent) {
        toast.success(`${newOrg.name} was added. We emailed ${newOrg.adminEmail} a link to set their password.`);
      } else {
        toast.error(`${newOrg.name} was added, but the email could not be sent. Open the hospital and send the invitation again.`);
      }
      router.push(superAdminPath('hospitals'));
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'We could not add this hospital. Please try again.';
      setError(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Link href={superAdminPath('hospitals')} className={`${styles.secondaryBtn} self-start`}>
        <ArrowLeft className="size-3.5" />
        All hospitals
      </Link>
      <PageHeading title="Add hospital" description="We email the administrator a link to set their own password." />
      <div className={`${styles.card} max-w-[720px] p-5 sm:p-6`}>
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Organization Info Section */}
            <div className="space-y-4">
              <h2 className="text-[16px] font-semibold">
                Hospital
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FloatingLabelInput
                  label="Hospital name"
                  value={orgName}
                  onChange={setOrgName}
                  required
                />
                <FloatingLabelInput
                  label="Hospital code (e.g. APOLLO)"
                  value={orgCode}
                  onChange={setOrgCode}
                  required
                />
              </div>
            </div>

            {/* Admin Details Section */}
            <div className="border-t border-[var(--doc-border)] pt-6 space-y-4">
              <h2 className="text-[16px] font-semibold">
                Administrator
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FloatingLabelInput
                  label="Full name"
                  value={adminName}
                  onChange={setAdminName}
                  required
                />
                <FloatingLabelInput
                  label="Phone"
                  value={adminPhone}
                  onChange={setAdminPhone}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FloatingLabelInput
                  label="Email"
                  type="email"
                  value={adminEmail}
                  onChange={setAdminEmail}
                  required
                />
              </div>
            </div>

            {error ? (
              <p role="alert" className="text-[13px] text-[var(--doc-error-text)]">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2 border-t border-[var(--doc-border)] pt-5">
              <Link href={superAdminPath('hospitals')} className={styles.secondaryBtn}>
                Cancel
              </Link>
              <button type="submit" disabled={saving} className={styles.primaryBtn}>
                {saving ? 'Adding…' : 'Add and invite'}
              </button>
            </div>
          </form>
      </div>
    </>
  );
}
