'use client';

import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { ApiError, api, withEmergencyReason } from '@/lib/api';
import type { DoctorMembershipStatus, DocIdRequestResult, PatientSummary } from '@candela/shared';
import { DoctorDashboardSkeleton } from '@/components/common/Skeleton';
import { SearchInput } from '@/components/common/SearchInput';
import { FloatingLabelInput } from '@/components/ui/FloatingLabelInput';
import { CopyButton } from '@/components/ui/CopyButton';
import { OrganizationProfileForm } from '@/components/profile/OrganizationProfileForm';
import { AdminDialog } from '@/components/admin/AdminDialog';
import { AdminHeader } from '@/components/admin/AdminHeader';
import { AdminOverview, type DoctorFilter, type PatientFilter } from '@/components/admin/AdminOverview';
import { AdminPatientTable } from '@/components/admin/AdminPatientTable';
import { AdminSidebar } from '@/components/admin/AdminSidebar';
import { LibraryManager } from '@/components/records/LibraryManager';
import {
  ADMIN_SECTIONS,
  doctorDisplayName,
  formatDate,
  initials,
  type AdminDoctorSummary,
  type AdminSection,
} from '@/components/admin/admin-types';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { ArrowLeft, ChevronRight, Plus, RefreshCw } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useCallback, useEffect, useMemo, useState } from 'react';

const NAV_EXPANDED_KEY = 'candela.admin.navExpanded';
const DANGER_BTN = `${styles.secondaryBtn} !border-[var(--doc-error-border)] !text-[var(--doc-error-text)] hover:!bg-[var(--doc-error-bg)]`;

function readSection(value: string | null): AdminSection {
  return (ADMIN_SECTIONS as readonly string[]).includes(value ?? '') ? (value as AdminSection) : 'overview';
}

function StatusBadge({ doctor }: { doctor: AdminDoctorSummary }) {
  const status = doctor.organizationMembershipStatus;
  if (!status) return null;
  const notActivated = Boolean(doctor.invitationPending) && status === 'active';
  const tone =
    doctor.organizationMembershipNeedsReview || status === 'suspended' || notActivated
      ? 'border-[var(--doc-warning-border)] bg-[var(--doc-warning-bg)] text-[var(--doc-warning-text)]'
      : status === 'active'
        ? 'border-[var(--doc-success-border)] bg-[var(--doc-success-bg)] text-[var(--doc-success-text)]'
        : 'border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] text-[var(--doc-muted)]';
  return (
    <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium capitalize ${tone}`}>
      {doctor.organizationMembershipNeedsReview ? 'Needs review' : notActivated ? 'Not activated' : status}
    </span>
  );
}

function FilterTabs<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: T; label: string; count: number }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex max-w-full overflow-x-auto rounded-xl border border-[var(--doc-border)] bg-white p-1"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-semibold transition focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)] ${
            value === option.value
              ? 'bg-[var(--doc-primary-soft)] text-[var(--doc-primary)]'
              : 'text-[var(--doc-muted)] hover:text-[var(--doc-text)]'
          }`}
        >
          {option.label} <span className="font-medium tabular-nums">{option.count}</span>
        </button>
      ))}
    </div>
  );
}

function PageHeading({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-balance text-[21px] font-semibold">{title}</h1>
        <p className="mt-0.5 text-pretty text-[13px] text-[var(--doc-muted)]">{description}</p>
      </div>
      {action}
    </div>
  );
}

function patientMatches(p: PatientSummary, q: string): boolean {
  return (
    p.name.toLowerCase().includes(q) ||
    p.email.toLowerCase().includes(q) ||
    Boolean(p.phone?.toLowerCase().includes(q)) ||
    Boolean(p.doctorName?.toLowerCase().includes(q)) ||
    Boolean(p.referralCode?.toLowerCase().includes(q)) ||
    Boolean(p.previousReferralCodes?.some((c) => c.toLowerCase().includes(q)))
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<DoctorDashboardSkeleton />}>
      <AdminDashboard />
    </Suspense>
  );
}

function AdminDashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, loading, logout } = useAuth();
  const toast = useToast();
  const [doctors, setDoctors] = useState<AdminDoctorSummary[]>([]);
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [loadError, setLoadError] = useState('');
  const [createError, setCreateError] = useState('');
  const [transferError, setTransferError] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);

  const section = readSection(searchParams.get('section'));
  const selectedDoctorId = section === 'doctors' ? searchParams.get('doctor') : null;
  const [navExpanded, setNavExpanded] = useState(true);
  const [navOpen, setNavOpen] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  const [doctorSearch, setDoctorSearch] = useState('');
  const [doctorFilter, setDoctorFilter] = useState<DoctorFilter>('all');
  const [patientSearch, setPatientSearch] = useState('');
  const [patientFilter, setPatientFilter] = useState<PatientFilter>('all');
  const [doctorPatientFilter, setDoctorPatientFilter] = useState('');

  // Delete Confirmation Modal State
  const [deleteDoctor, setDeleteDoctor] = useState<AdminDoctorSummary | null>(null);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [membershipAction, setMembershipAction] = useState<{
    doctor: AdminDoctorSummary;
    status: DoctorMembershipStatus;
  } | null>(null);
  const [membershipSaving, setMembershipSaving] = useState(false);
  const [membershipError, setMembershipError] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [transferPatientId, setTransferPatientId] = useState('');
  const [transferCode, setTransferCode] = useState('');
  const [transferSaving, setTransferSaving] = useState(false);
  const [resendBusyId, setResendBusyId] = useState<string | null>(null);
  const organizationLabel = session?.organization?.name ?? session?.user.organizationId ?? null;

  const load = useCallback(async () => {
    try {
      const [nextDoctors, nextPatients] = await Promise.all([
        api<AdminDoctorSummary[]>('/api/admin/doctors'),
        api<PatientSummary[]>('/api/admin/patients'),
      ]);
      setDoctors(nextDoctors);
      setPatients(nextPatients);
      setLoadError('');
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (loading) {
      return;
    }
    if (!session || (session.user.role !== 'admin' && session.user.role !== 'super_admin')) {
      router.replace('/');
      return;
    }
    load().catch((err) => setLoadError(err instanceof ApiError ? err.message : 'Failed to load'));
  }, [loading, session, router, load]);

  useEffect(() => {
    try {
      setNavExpanded(window.localStorage.getItem(NAV_EXPANDED_KEY) !== '0');
    } catch {
      /* storage unavailable: keep the default */
    }
  }, []);

  function toggleNavExpanded() {
    const next = !navExpanded;
    setNavExpanded(next);
    try {
      window.localStorage.setItem(NAV_EXPANDED_KEY, next ? '1' : '0');
    } catch {
      /* storage unavailable: the choice lasts for this visit only */
    }
  }

  function openSection(next: AdminSection) {
    router.push(next === 'overview' ? '/admin' : `/admin?section=${next}`);
  }

  function openDoctor(doctorId: string) {
    setDoctorPatientFilter('');
    router.push(`/admin?section=doctors&doctor=${doctorId}`);
  }

  async function onRetry() {
    setRetrying(true);
    try {
      await load();
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Failed to load');
    } finally {
      setRetrying(false);
    }
  }

  async function onSignOut() {
    await logout();
    toast.info('Signed out successfully.');
    router.replace('/');
  }

  const doctorPatientCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of patients) {
      if (p.doctorId) {
        map.set(p.doctorId, (map.get(p.doctorId) || 0) + 1);
      }
    }
    return map;
  }, [patients]);

  const filteredDoctors = useMemo(() => {
    const q = doctorSearch.trim().toLowerCase();
    return doctors.filter(
      (d) =>
        (doctorFilter === 'all' || d.organizationMembershipStatus === doctorFilter) &&
        (!q ||
          d.name.toLowerCase().includes(q) ||
          d.email.toLowerCase().includes(q) ||
          d.referralCode.toLowerCase().includes(q) ||
          Boolean(d.phone?.toLowerCase().includes(q))),
    );
  }, [doctors, doctorFilter, doctorSearch]);

  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    return patients.filter(
      (p) =>
        (patientFilter === 'all' || (patientFilter === 'assigned') === Boolean(p.doctorId)) &&
        (!q || patientMatches(p, q)),
    );
  }, [patients, patientFilter, patientSearch]);

  const selectedDoctor = useMemo(() => {
    if (!selectedDoctorId) return null;
    return doctors.find((d) => d.id === selectedDoctorId) || null;
  }, [doctors, selectedDoctorId]);

  const selectedDoctorPatients = useMemo(() => {
    if (!selectedDoctorId) return [];
    const docPatients = patients.filter((p) => p.doctorId === selectedDoctorId);
    const q = doctorPatientFilter.trim().toLowerCase();
    if (!q) return docPatients;
    return docPatients.filter((p) => patientMatches(p, q));
  }, [patients, selectedDoctorId, doctorPatientFilter]);

  async function onCreateDoctor(e: FormEvent) {
    e.preventDefault();
    setCreateError('');
    setSaving(true);
    const doctorName = name.trim();
    try {
      const created = await api<{ email: string; invitation: { emailSent: boolean } | null }>('/api/admin/doctors', {
        method: 'POST',
        body: JSON.stringify({ name, phone, email }),
      });
      setName('');
      setPhone('');
      setEmail('');
      setShowCreate(false);
      if (created.invitation?.emailSent) {
        toast.success(`${doctorDisplayName(doctorName)} was added. We emailed ${created.email} a link to set their password.`);
      } else {
        toast.error(
          `${doctorDisplayName(doctorName)} was added, but the email could not be sent. Open the doctor and choose Resend invitation.`,
        );
      }
      await load().catch(() => setLoadError('Doctor added, but the list could not refresh.'));
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not create doctor';
      setCreateError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  function openCreate() {
    setCreateError('');
    setShowCreate(true);
  }

  function closeCreate() {
    setShowCreate(false);
  }

  function openDeleteModal(doctor: AdminDoctorSummary) {
    setDeleteDoctor(doctor);
    setDeleteError('');
  }

  function closeDeleteModal() {
    setDeleteDoctor(null);
    setDeleteError('');
  }

  async function onConfirmDeleteDoctor() {
    if (!deleteDoctor) return;
    const deletedName = deleteDoctor.name;
    setDeleteError('');
    setDeleteSaving(true);
    try {
      await api(`/api/admin/doctors/${deleteDoctor.id}`, {
        method: 'DELETE',
      });
      closeDeleteModal();
      if (selectedDoctorId) router.replace('/admin?section=doctors');
      toast.info(`Deleted doctor account for ${doctorDisplayName(deletedName)}.`);
      await load().catch(() => setLoadError('Doctor deleted, but the list could not refresh.'));
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not delete doctor';
      setDeleteError(msg);
      toast.error(msg);
    } finally {
      setDeleteSaving(false);
    }
  }

  function openMembershipAction(doctor: AdminDoctorSummary, status: DoctorMembershipStatus) {
    if (doctor.organizationMembershipNeedsReview) {
      toast.error('This doctor has inconsistent membership records. Contact a platform administrator to review them.');
      return;
    }
    setMembershipError('');
    setMembershipAction({ doctor, status });
  }

  async function onConfirmMembershipAction() {
    if (!membershipAction) return;
    const organizationId = session?.organization?.id ?? session?.user.organizationId;
    if (!organizationId) {
      setMembershipError('Your account is not assigned to an organization.');
      return;
    }
    setMembershipSaving(true);
    setMembershipError('');
    try {
      await api(`/api/organizations/${organizationId}/memberships/${membershipAction.doctor.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: membershipAction.status }),
      });
      const label = membershipAction.status === 'ended'
        ? 'ended'
        : membershipAction.status === 'suspended'
          ? 'suspended'
          : 'reactivated';
      setMembershipAction(null);
      toast.success(`${doctorDisplayName(membershipAction.doctor.name)}'s organisation membership was ${label}.`);
      try {
        await load();
      } catch {
        setLoadError('Membership updated, but the page could not refresh. Retry to see the latest status.');
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not update this membership';
      setMembershipError(msg);
      toast.error(msg);
    } finally {
      setMembershipSaving(false);
    }
  }

  /** Ended memberships cannot be reopened. An accepted invitation starts a new one. */
  async function onInviteBack(doctor: AdminDoctorSummary) {
    const organizationId = session?.organization?.id ?? session?.user.organizationId;
    if (!organizationId) return;
    setInviteBusy(true);
    try {
      const result = await api<{ emailSent: boolean }>(`/api/organizations/${organizationId}/memberships/invitations`, {
        method: 'POST',
        body: JSON.stringify({ doctorId: doctor.id }),
      });
      if (result.emailSent) {
        toast.success(`Invitation sent to ${doctor.email}. They rejoin once they accept it.`);
      } else {
        toast.error('The invitation email could not be sent. Try again shortly.');
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not send the invitation');
    } finally {
      setInviteBusy(false);
    }
  }

  async function onResendDoctorInvitation(doctor: AdminDoctorSummary) {
    setInviteBusy(true);
    try {
      const result = await api<{ emailSent: boolean }>(`/api/admin/doctors/${doctor.id}/invitations/resend`, {
        method: 'POST',
      });
      if (result.emailSent) {
        toast.success(`Invitation sent to ${doctor.email}. Earlier links no longer work.`);
      } else {
        toast.error('The invitation email could not be sent. Try again shortly.');
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not send the invitation');
    } finally {
      setInviteBusy(false);
    }
  }

  async function onResendInvitation(patient: PatientSummary) {
    setResendBusyId(patient.id);
    try {
      const isSa = session?.user.role === 'super_admin';
      let init: RequestInit = { method: 'POST' };
      if (isSa) {
        const reason = window.prompt(
          'Emergency intervention reason (required for Super Admin resend):',
        );
        if (!reason || reason.trim().length < 3) {
          toast.error('An emergency reason is required');
          return;
        }
        init = withEmergencyReason(reason, init);
      }
      const path = isSa
        ? `/api/super-admin/patients/${patient.id}/invitations/resend`
        : `/api/admin/patients/${patient.id}/invitations/resend`;
      const result = await api<{ emailSent: boolean; expiresAt: string }>(path, init);
      if (result.emailSent) {
        toast.success(
          `Invitation resent to ${patient.email} (expires ${new Date(result.expiresAt).toLocaleString('en-GB')}).`,
        );
      } else {
        toast.error('Invitation was renewed, but the email could not be sent. Try again shortly.');
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not resend invitation';
      toast.error(msg);
    } finally {
      setResendBusyId(null);
    }
  }

  async function onTransfer(e: FormEvent) {
    e.preventDefault();
    setTransferError('');
    setTransferSaving(true);
    try {
      const result = await api<DocIdRequestResult>('/api/docid/transfers', {
        method: 'POST',
        body: JSON.stringify({
          patientId: transferPatientId,
          referralCode: transferCode.trim().toUpperCase(),
        }),
      });
      setTransferCode('');
      setTransferPatientId('');
      toast.success(
        result.emailSent
          ? `Transfer requested. The patient must confirm DocID ${result.targetReferralCode} by email.`
          : `Transfer requested for DocID ${result.targetReferralCode}. The patient can confirm in their dashboard if the email is delayed.`,
      );
      await load().catch(() => setLoadError('Transfer requested, but the page could not refresh.'));
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not request transfer';
      setTransferError(msg);
      toast.error(msg);
    } finally {
      setTransferSaving(false);
    }
  }

  if (loading || dataLoading || !session || (session.user.role !== 'admin' && session.user.role !== 'super_admin')) {
    return <DoctorDashboardSkeleton />;
  }

  const isSuperAdmin = session.user.role === 'super_admin';
  const orgName = session.organization?.name ?? 'this organisation';
  const statusCount = (status: DoctorMembershipStatus) =>
    doctors.filter((d) => d.organizationMembershipStatus === status).length;
  const assignedCount = patients.filter((p) => p.doctorId).length;

  const membershipButtons = (doctor: AdminDoctorSummary) => {
    const status = doctor.organizationMembershipStatus;
    if (isSuperAdmin || !status) return null;
    if (status === 'ended') {
      return (
        <button
          type="button"
          disabled={inviteBusy || doctor.organizationMembershipNeedsReview}
          onClick={() => void onInviteBack(doctor)}
          className={styles.secondaryBtn}
        >
          {inviteBusy ? 'Sending…' : 'Invite back'}
        </button>
      );
    }
    const disabled = doctor.organizationMembershipNeedsReview;
    return (
      <>
        {doctor.invitationPending && status === 'active' && (
          <button
            type="button"
            disabled={inviteBusy}
            onClick={() => void onResendDoctorInvitation(doctor)}
            className={styles.secondaryBtn}
          >
            {inviteBusy ? 'Sending…' : 'Resend invitation'}
          </button>
        )}
        <button
          type="button"
          disabled={disabled}
          onClick={() => openMembershipAction(doctor, status === 'active' ? 'suspended' : 'active')}
          className={styles.secondaryBtn}
        >
          {status === 'active' ? 'Suspend' : 'Reactivate'}
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => openMembershipAction(doctor, 'ended')}
          className={DANGER_BTN}
        >
          End membership
        </button>
      </>
    );
  };

  return (
    <div className={styles.doctorShell}>
      <div className={styles.layoutFrame}>
        <AdminSidebar
          activeSection={section}
          adminName={session.user.name}
          subtitle={isSuperAdmin ? 'All organisations' : organizationLabel ?? 'No organisation assigned'}
          isSuperAdmin={isSuperAdmin}
          onSelectSection={openSection}
          onSignOut={() => void onSignOut()}
          expanded={navExpanded}
          onToggleExpanded={toggleNavExpanded}
          mobileOpen={navOpen}
          onCloseMobile={() => setNavOpen(false)}
        />

        <div className={styles.mainColumn}>
          <AdminHeader navOpen={navOpen} onOpenNav={() => setNavOpen(true)} />

          <main className={styles.mainContainer}>
            {!isSuperAdmin && !organizationLabel && (
              <p
                role="alert"
                className="rounded-xl border border-[var(--doc-warning-border)] bg-[var(--doc-warning-bg)] px-4 py-3 text-[13px] text-[var(--doc-warning-text)]"
              >
                Your Hospital Admin account is not assigned to an organisation. Contact a platform administrator.
              </p>
            )}
            {loadError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--doc-error-border)] bg-[var(--doc-error-bg)] px-4 py-3"
              >
                <p className="text-[13px] font-medium text-[var(--doc-error-text)]">{loadError}</p>
                <button
                  type="button"
                  onClick={() => void onRetry()}
                  disabled={retrying}
                  className={styles.secondaryBtn}
                >
                  <RefreshCw className="size-3.5" />
                  {retrying ? 'Retrying…' : 'Retry'}
                </button>
              </div>
            )}

            {section === 'overview' && (
              <>
                <PageHeading
                  title={isSuperAdmin ? 'Admin overview' : session.organization?.name ?? 'Admin overview'}
                  description={
                    isSuperAdmin
                      ? 'Doctors and patients across Candela organisations.'
                      : 'Doctors and patients in your organisation.'
                  }
                />
                <AdminOverview
                  doctors={doctors}
                  patients={patients}
                  patientCounts={doctorPatientCountMap}
                  isSuperAdmin={isSuperAdmin}
                  onOpenDoctors={(filter) => {
                    setDoctorFilter(filter);
                    openSection('doctors');
                  }}
                  onOpenPatients={(filter) => {
                    setPatientFilter(filter);
                    openSection('patients');
                  }}
                  onOpenTransfers={() => openSection('transfers')}
                  onOpenDoctor={openDoctor}
                  onAddDoctor={openCreate}
                />
              </>
            )}

            {section === 'doctors' && !selectedDoctorId && (
              <>
                <PageHeading
                  title="Doctors"
                  description={
                    isSuperAdmin
                      ? 'Open a doctor to see their patients or delete the account.'
                      : 'Open a doctor to see their patients or change their membership.'
                  }
                  action={
                    <button type="button" onClick={openCreate} className={styles.primaryBtn}>
                      <Plus className="size-4" />
                      Add doctor
                    </button>
                  }
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <SearchInput
                    value={doctorSearch}
                    onChange={setDoctorSearch}
                    placeholder="Search name, DocID, email…"
                    className="w-full sm:w-80"
                    aria-label="Search doctors"
                  />
                  {!isSuperAdmin && (
                    <FilterTabs
                      label="Filter doctors by membership"
                      value={doctorFilter}
                      onChange={setDoctorFilter}
                      options={[
                        { value: 'all', label: 'All', count: doctors.length },
                        { value: 'active', label: 'Active', count: statusCount('active') },
                        { value: 'suspended', label: 'Suspended', count: statusCount('suspended') },
                        { value: 'ended', label: 'Ended', count: statusCount('ended') },
                      ]}
                    />
                  )}
                </div>
                {filteredDoctors.length === 0 ? (
                  <div className={`${styles.card} p-10 text-center text-[13px] text-[var(--doc-muted)]`}>
                    {doctors.length === 0 ? 'No doctors yet. Add one to get started.' : 'No doctors match your search or filter.'}
                  </div>
                ) : (
                  <ul className={`${styles.card} divide-y divide-[var(--doc-border)] overflow-hidden`}>
                    {filteredDoctors.map((doctor) => {
                      const count = doctorPatientCountMap.get(doctor.id) ?? 0;
                      return (
                        <li
                          key={`${doctor.id}-${doctor.organizationMembershipStatus ?? 'platform'}`}
                          className="flex items-center gap-3 px-4 py-4 transition-colors hover:bg-[var(--doc-surface-subtle)] sm:gap-5 sm:px-5"
                        >
                          <button
                            type="button"
                            onClick={() => openDoctor(doctor.id)}
                            className="group flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--doc-primary)]"
                          >
                            <span
                              aria-hidden
                              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--doc-primary-soft)] text-[12px] font-semibold text-[var(--doc-primary)]"
                            >
                              {initials(doctor.name)}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-2">
                                <span className="truncate text-[14px] font-semibold group-hover:text-[var(--doc-primary)]">
                                  {doctorDisplayName(doctor.name)}
                                </span>
                                <StatusBadge doctor={doctor} />
                              </span>
                              <span className="block truncate text-[12px] text-[var(--doc-muted)]">
                                {doctor.email} · {doctor.phone || 'No phone'}
                              </span>
                              <span className="block text-[12px] text-[var(--doc-muted)]">
                                {count} {count === 1 ? 'patient' : 'patients'}
                                {doctor.organizationMembershipJoinedAt &&
                                  ` · Joined ${formatDate(doctor.organizationMembershipJoinedAt)}`}
                                {doctor.organizationMembershipEndedAt &&
                                  ` · Ended ${formatDate(doctor.organizationMembershipEndedAt)}`}
                              </span>
                            </span>
                            <ChevronRight className="size-4 shrink-0 text-[var(--doc-muted-soft)] group-hover:text-[var(--doc-primary)]" />
                          </button>
                          <span className="hidden w-[92px] shrink-0 sm:flex items-center justify-between text-[13px] font-semibold tracking-wider text-[var(--doc-primary)]">
                            {doctor.referralCode}
                            <CopyButton text={doctor.referralCode} label="DocID" iconSize={13} />
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}

            {section === 'doctors' && selectedDoctorId && (
              <>
                <button
                  type="button"
                  onClick={() => openSection('doctors')}
                  className={`${styles.secondaryBtn} self-start`}
                >
                  <ArrowLeft className="size-3.5" />
                  All doctors
                </button>
                {!selectedDoctor ? (
                  <div className={`${styles.card} p-10 text-center text-[13px] text-[var(--doc-muted)]`}>
                    This doctor is no longer in the list.
                  </div>
                ) : (
                  <>
                    <section
                      className={`${styles.card} flex flex-col justify-between gap-4 p-5 sm:p-6 xl:flex-row xl:items-center`}
                    >
                      <div className="flex min-w-0 items-center gap-4">
                        <span
                          aria-hidden
                          className="flex size-12 shrink-0 items-center justify-center rounded-[13px] bg-[var(--doc-primary)] text-[15px] font-bold text-white"
                        >
                          {initials(selectedDoctor.name)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h1 className="text-[18px] font-semibold">{doctorDisplayName(selectedDoctor.name)}</h1>
                            <StatusBadge doctor={selectedDoctor} />
                          </div>
                          <p className="mt-0.5 break-words text-[13px] text-[var(--doc-muted)]">
                            {selectedDoctor.email} · {selectedDoctor.phone || 'No phone'}
                          </p>
                          <p className="mt-0.5 inline-flex items-center gap-1 text-[13px] text-[var(--doc-muted)]">
                            DocID
                            <span className="font-semibold tracking-wider text-[var(--doc-primary)]">
                              {selectedDoctor.referralCode}
                            </span>
                            <CopyButton text={selectedDoctor.referralCode} label="DocID" iconSize={13} />
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {membershipButtons(selectedDoctor)}
                        {isSuperAdmin && (
                          <button type="button" onClick={() => openDeleteModal(selectedDoctor)} className={DANGER_BTN}>
                            Delete doctor
                          </button>
                        )}
                      </div>
                    </section>
                    {selectedDoctor.organizationMembershipStatus === 'suspended' &&
                      (doctorPatientCountMap.get(selectedDoctor.id) ?? 0) > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--doc-warning-border)] bg-[var(--doc-warning-bg)] px-4 py-3 text-[13px] text-[var(--doc-warning-text)]">
                          <p>
                            This doctor can&apos;t see these patients while suspended. Reactivate the doctor or transfer
                            the patients so someone is looking after them.
                          </p>
                          <button type="button" onClick={() => openSection('transfers')} className={styles.secondaryBtn}>
                            Transfer patients
                          </button>
                        </div>
                      )}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-[16px] font-semibold">
                        Patients{' '}
                        <span className="tabular-nums text-[var(--doc-muted)]">
                          {doctorPatientCountMap.get(selectedDoctor.id) ?? 0}
                        </span>
                      </h2>
                      <SearchInput
                        value={doctorPatientFilter}
                        onChange={setDoctorPatientFilter}
                        placeholder="Search this doctor's patients…"
                        className="w-full sm:w-80"
                        aria-label="Search this doctor's patients"
                      />
                    </div>
                    <AdminPatientTable
                      patients={selectedDoctorPatients}
                      emptyMessage={
                        doctorPatientFilter ? 'No patients match your search.' : 'This doctor has no patients yet.'
                      }
                      resendBusyId={resendBusyId}
                      onResend={(p) => void onResendInvitation(p)}
                    />
                  </>
                )}
              </>
            )}

            {section === 'patients' && (
              <>
                <PageHeading
                  title="Patients"
                  description={
                    isSuperAdmin ? 'All patients across Candela organisations.' : 'Everyone enrolled in your organisation.'
                  }
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <SearchInput
                    value={patientSearch}
                    onChange={setPatientSearch}
                    placeholder="Search name, doctor, DocID…"
                    className="w-full sm:w-96"
                    aria-label="Search patients"
                  />
                  <FilterTabs
                    label="Filter patients by doctor"
                    value={patientFilter}
                    onChange={setPatientFilter}
                    options={[
                      { value: 'all', label: 'All', count: patients.length },
                      { value: 'assigned', label: 'With doctor', count: assignedCount },
                      { value: 'unassigned', label: 'No doctor', count: patients.length - assignedCount },
                    ]}
                  />
                </div>
                <AdminPatientTable
                  patients={filteredPatients}
                  showDoctor
                  emptyMessage={patients.length === 0 ? 'No patients yet.' : 'No patients match your search or filter.'}
                  resendBusyId={resendBusyId}
                  onResend={(p) => void onResendInvitation(p)}
                />
              </>
            )}

            {section === 'transfers' && (
              <>
                <PageHeading
                  title="Transfers"
                  description="Move a patient to another doctor using that doctor's DocID."
                />
                <section className={`${styles.card} max-w-[620px] p-5 sm:p-6`}>
                  <h2 className="text-[16px] font-semibold">Request a transfer</h2>
                  <p className="mt-1 text-pretty text-[13px] text-[var(--doc-muted)]">
                    We email the patient to confirm. Nothing changes until they do, and their current DocID stays in
                    their history.
                  </p>
                  <form onSubmit={onTransfer} className="mt-5 space-y-5">
                    <label className="block text-[13px] font-semibold">
                      Patient
                      <select
                        className="mt-2 w-full rounded-[13px] border border-[var(--doc-border)] bg-white px-[13px] py-[13px] text-[13px] font-normal focus:border-[var(--doc-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                        value={transferPatientId}
                        onChange={(e) => setTransferPatientId(e.target.value)}
                        required
                      >
                        <option value="">Select patient</option>
                        {patients
                          .filter((patient) => patient.doctorId)
                          .map((patient) => (
                            <option key={patient.id} value={patient.id}>
                              {patient.name} ({patient.referralCode || 'DocID'})
                            </option>
                          ))}
                      </select>
                    </label>
                    <FloatingLabelInput
                      label="New doctor's DocID"
                      value={transferCode}
                      onChange={(v) => setTransferCode(v.toUpperCase())}
                      minLength={6}
                      maxLength={6}
                      required
                      scale="golden"
                      className="[&_input]:font-semibold [&_input]:uppercase [&_input]:tracking-widest"
                    />
                    {transferError && (
                      <p role="alert" className="text-[13px] font-medium text-[var(--doc-error-text)]">
                        {transferError}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={transferSaving || !transferPatientId || transferCode.trim().length !== 6}
                      className={styles.primaryBtn}
                    >
                      {transferSaving ? 'Sending…' : 'Request transfer'}
                    </button>
                  </form>
                </section>
              </>
            )}

            {section === 'devices' && !isSuperAdmin && (
              <>
                <PageHeading
                  title="Device records"
                  description="Set up folders and sheets once. Doctors reuse them for all their patients."
                />
                <LibraryManager />
              </>
            )}

            {section === 'organization' && (
              <>
                <PageHeading title="Organisation profile" description="Your organisation's details, logo and address." />
                <OrganizationProfileForm />
              </>
            )}
          </main>
        </div>
      </div>

      {showCreate && (
        <AdminDialog
          title="Add doctor"
          description="Creates their account and DocID. We email them a link to set their own password."
          busy={saving}
          onClose={closeCreate}
        >
          <form onSubmit={onCreateDoctor} className="space-y-5">
            <FloatingLabelInput label="Name" value={name} onChange={setName} required scale="golden" />
            <FloatingLabelInput label="Phone" value={phone} onChange={setPhone} required scale="golden" />
            <FloatingLabelInput label="Email" type="email" value={email} onChange={setEmail} required scale="golden" />
            {createError && (
              <p role="alert" className="text-[13px] font-medium text-[var(--doc-error-text)]">
                {createError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={closeCreate} disabled={saving} className={styles.secondaryBtn}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={styles.primaryBtn}>
                {saving ? 'Adding…' : 'Add doctor'}
              </button>
            </div>
          </form>
        </AdminDialog>
      )}

      {deleteDoctor && (
        <AdminDialog
          title={`Delete ${doctorDisplayName(deleteDoctor.name)}?`}
          description={
            <>
              This deletes the account for {deleteDoctor.email}, removes DocID{' '}
              <strong>{deleteDoctor.referralCode}</strong> and unlinks any patients this doctor manages.
            </>
          }
          busy={deleteSaving}
          onClose={closeDeleteModal}
        >
          {deleteError && (
            <p role="alert" className="mb-4 text-[13px] font-medium text-[var(--doc-error-text)]">
              {deleteError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={closeDeleteModal} disabled={deleteSaving} className={styles.secondaryBtn}>
              Cancel
            </button>
            <button type="button" onClick={onConfirmDeleteDoctor} disabled={deleteSaving} className={DANGER_BTN}>
              {deleteSaving ? 'Deleting…' : 'Delete doctor'}
            </button>
          </div>
        </AdminDialog>
      )}

      {membershipAction && (
        <AdminDialog
          title={
            membershipAction.status === 'ended'
              ? 'End organisation membership?'
              : membershipAction.status === 'suspended'
                ? 'Suspend organisation membership?'
                : 'Reactivate organisation membership?'
          }
          description={
            membershipAction.status === 'ended'
              ? `${doctorDisplayName(membershipAction.doctor.name)} will leave ${orgName} permanently. This can't be undone: to return, they must accept a new invitation. Their account and DocID keep working elsewhere.`
              : membershipAction.status === 'suspended'
                ? `${doctorDisplayName(membershipAction.doctor.name)} will immediately lose access to their patients in ${orgName}. This is temporary: you can reactivate them at any time.`
                : `${doctorDisplayName(membershipAction.doctor.name)} will regain access to ${orgName}.`
          }
          busy={membershipSaving}
          onClose={() => setMembershipAction(null)}
        >
          {membershipAction.status !== 'active' && (doctorPatientCountMap.get(membershipAction.doctor.id) ?? 0) > 0 && (
            <p className="mb-4 rounded-xl border border-[var(--doc-warning-border)] bg-[var(--doc-warning-bg)] p-3 text-[12px] text-[var(--doc-warning-text)]">
              {membershipAction.status === 'ended'
                ? 'This doctor still has patients here. Transfer all of them to another doctor first.'
                : 'Their patients stay listed under them and can keep practising, but no doctor will be following them until you reactivate or transfer.'}
            </p>
          )}
          {membershipError && (
            <p role="alert" className="mb-4 text-[13px] font-medium text-[var(--doc-error-text)]">
              {membershipError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMembershipAction(null)}
              disabled={membershipSaving}
              className={styles.secondaryBtn}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirmMembershipAction}
              disabled={membershipSaving}
              className={membershipAction.status === 'ended' ? DANGER_BTN : styles.primaryBtn}
            >
              {membershipSaving
                ? 'Saving…'
                : membershipAction.status === 'ended'
                  ? 'End membership'
                  : membershipAction.status === 'suspended'
                    ? 'Suspend'
                    : 'Reactivate'}
            </button>
          </div>
        </AdminDialog>
      )}
    </div>
  );
}
