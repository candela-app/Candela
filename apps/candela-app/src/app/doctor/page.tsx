'use client';

import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { ApiError, api, getDoctorDashboardSummary, withOrganizationId } from '@/lib/api';
import {
  readRecentlyViewedPatients,
  type RecentPatientEntry,
} from '@/lib/doctor-recent-patients';
import { sortByName } from '@candela/shared';
import type {
  CreateDoctorPatientResponse,
  DoctorDashboardSummary,
  DoctorOrganizationMembershipView,
  IncomingDocIdRequest,
  PatientSummary,
} from '@candela/shared';
import { AlphabetList, letterRow } from '@/components/common/AlphabetList';
import { DoctorDashboardSkeleton } from '@/components/common/Skeleton';
import { DoctorCaseloadAnalytics } from '@/components/doctor/DoctorCaseloadAnalytics';
import { DoctorHeader } from '@/components/doctor/DoctorHeader';
import { DoctorOverview } from '@/components/doctor/DoctorOverview';
import { DoctorClinics } from '@/components/doctor/DoctorClinics';
import { DoctorHospitalRecords } from '@/components/doctor/DoctorHospitalRecords';
import { DoctorInsights } from '@/components/doctor/DoctorInsights';
import { DoctorInvitations } from '@/components/doctor/DoctorInvitations';
import { DoctorPrescriptions } from '@/components/doctor/DoctorPrescriptions';
import { DoctorRecentPractice } from '@/components/doctor/DoctorRecentPractice';
import { DoctorReview } from '@/components/doctor/DoctorReview';
import { DoctorShell } from '@/components/doctor/DoctorShell';
import { GamesGuide } from '@/components/doctor/GamesGuide';
import { DOCTOR_HELP } from '@/components/doctor/doctor-help';
import { doctorPath, readDoctorSection, type DoctorSection } from '@/components/doctor/sections';
import { HelpPage } from '@/components/patient/HelpPage';
import { PatientAnnouncementsPage } from '@/components/patient/PatientAnnouncementsPage';
import { useAnnouncements } from '@/lib/use-announcements';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { ArrowRightIcon, PlusIcon, SearchIcon, UsersIcon, XIcon } from '@/components/icons/VectorIcons';
import { FloatingLabelInput } from '@/components/ui/FloatingLabelInput';
import { DoctorAccountCard } from '@/components/profile/DoctorAccountCard';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useCallback, useEffect, useMemo, useState } from 'react';

const ORG_STORAGE_KEY = 'candela.doctor.activeOrganizationId';

function patientInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function filterPatients(patients: PatientSummary[], query: string, active: boolean): PatientSummary[] {
  const q = query.trim().toLowerCase();
  if (!q || !active) return patients;
  return patients.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q) ||
      p.phone.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q),
  );
}

export default function DoctorPage() {
  return (
    <Suspense fallback={<DoctorDashboardSkeleton />}>
      <DoctorDashboard />
    </Suspense>
  );
}

function DoctorDashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, loading } = useAuth();
  const toast = useToast();

  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [patientsLoading, setPatientsLoading] = useState(true);
  const [patientsError, setPatientsError] = useState('');

  const [incoming, setIncoming] = useState<IncomingDocIdRequest[]>([]);
  const [incomingLoading, setIncomingLoading] = useState(true);
  const [incomingError, setIncomingError] = useState('');
  const [incomingBusy, setIncomingBusy] = useState<string | null>(null);

  const [summary, setSummary] = useState<DoctorDashboardSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState('');

  const [memberships, setMemberships] = useState<DoctorOrganizationMembershipView[]>([]);
  const [organizationId, setOrganizationId] = useState('');

  const [recentEntries, setRecentEntries] = useState<RecentPatientEntry[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [listTab, setListTab] = useState<'create' | 'patients'>('patients');
  const announcements = useAnnouncements();

  const [createError, setCreateError] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);

  const section = readDoctorSection(searchParams.get('section'));

  const activeMemberships = useMemo(
    () => memberships.filter((m) => m.membershipStatus === 'active'),
    [memberships],
  );

  const filteredPatients = useMemo(
    () => sortByName(filterPatients(patients, searchQuery, searchOpen)),
    [patients, searchQuery, searchOpen],
  );

  const loadPatients = useCallback(async () => {
    setPatientsLoading(true);
    setPatientsError('');
    try {
      const next = await api<PatientSummary[]>('/api/doctors/me/patients');
      setPatients(next);
    } catch (err) {
      setPatientsError(err instanceof ApiError ? err.message : 'Failed to load Sparks.');
    } finally {
      setPatientsLoading(false);
    }
  }, []);

  const loadIncoming = useCallback(async () => {
    setIncomingLoading(true);
    setIncomingError('');
    try {
      const nextIncoming = await api<IncomingDocIdRequest[]>('/api/docid/incoming');
      setIncoming(nextIncoming);
    } catch (err) {
      setIncomingError(
        err instanceof ApiError ? err.message : 'Failed to load transfer requests.',
      );
    } finally {
      setIncomingLoading(false);
    }
  }, []);

  const loadOrganizations = useCallback(async () => {
    try {
      const orgs = await api<DoctorOrganizationMembershipView[]>('/api/me/organizations');
      const active = orgs.filter((m) => m.membershipStatus === 'active');
      setMemberships(orgs);
      setOrganizationId((current) => {
        if (current && active.some((m) => m.organizationId === current)) return current;
        const stored =
          typeof window !== 'undefined' ? window.localStorage.getItem(ORG_STORAGE_KEY) : null;
        if (stored && active.some((m) => m.organizationId === stored)) return stored;
        const primary = active.find((m) => m.isPrimary);
        return primary?.organizationId ?? active[0]?.organizationId ?? '';
      });
    } catch {
      // Non-fatal; patient creation button handles missing memberships gracefully.
    }
  }, []);

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    setSummaryError('');
    try {
      const nextSummary = await getDoctorDashboardSummary();
      setSummary(nextSummary);
    } catch (err) {
      setSummaryError(
        err instanceof ApiError ? err.message : 'Failed to load dashboard summary.',
      );
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (loading) {
      return;
    }
    if (!session || session.user.role !== 'doctor') {
      router.replace('/');
      return;
    }
    setRecentEntries(readRecentlyViewedPatients(session.user.id));
    void Promise.allSettled([
      loadPatients(),
      loadIncoming(),
      loadOrganizations(),
      loadSummary(),
    ]);
  }, [
    loading,
    session,
    router,
    loadPatients,
    loadIncoming,
    loadOrganizations,
    loadSummary,
  ]);

  useEffect(() => {
    if (session?.user.id && section === 'overview') {
      setRecentEntries(readRecentlyViewedPatients(session.user.id));
    }
  }, [section, session?.user.id]);

  function openSection(next: DoctorSection) {
    router.push(doctorPath(next));
  }

  function openCreatePatient() {
    setListTab('create');
    openSection('patients');
  }

  function handleSelectOrganization(nextOrgId: string) {
    setOrganizationId(nextOrgId);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ORG_STORAGE_KEY, nextOrgId);
    }
  }

  async function onCreatePatient(e: FormEvent) {
    e.preventDefault();
    setCreateError('');
    if (!organizationId) {
      const msg = 'Select an organisation before creating a Spark.';
      setCreateError(msg);
      toast.error(msg);
      return;
    }
    setSaving(true);
    const patientName = name.trim();
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(ORG_STORAGE_KEY, organizationId);
      }
      const created = await api<CreateDoctorPatientResponse>(
        '/api/doctors/me/patients',
        withOrganizationId(organizationId, {
          method: 'POST',
          body: JSON.stringify({
            name,
            phone,
            email,
          }),
        }),
      );
      setName('');
      setPhone('');
      setEmail('');
      await Promise.allSettled([loadPatients(), loadSummary()]);
      setListTab('patients');
      if (created.invitation?.emailSent) {
        toast.success(
          `Spark ${patientName} created. Invitation sent to ${created.patient.email} (expires ${new Date(created.invitation.expiresAt).toLocaleString('en-GB')}).`,
        );
      } else {
        toast.error(
          `Spark ${patientName} was created, but the invitation email could not be sent. Open the Spark profile to resend.`,
        );
      }
      router.push(
        `/doctor/patients/${created.patient.id}?invite=${created.invitation?.emailSent ? 'sent' : 'failed'}&expires=${encodeURIComponent(created.invitation?.expiresAt ?? '')}`,
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not create Spark';
      setCreateError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function settleIncoming(id: string, accept: boolean) {
    setIncomingBusy(id);
    try {
      await api(`/api/docid/requests/${id}/${accept ? 'accept' : 'reject'}`, { method: 'POST' });
      await Promise.allSettled([loadPatients(), loadIncoming(), loadSummary()]);
      toast.success(accept ? 'Spark attached to your DocID.' : 'Attach request rejected.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update request');
    } finally {
      setIncomingBusy(null);
    }
  }

  if (loading || !session || session.user.role !== 'doctor') {
    return <DoctorDashboardSkeleton />;
  }

  return (
    <DoctorShell
      session={session}
      active={section}
      pendingTransfers={incoming.length}
      header={(nav) => (
        <DoctorHeader
          {...nav}
          announcements={announcements}
          patients={patients}
          patientsLoading={patientsLoading}
          patientsError={patientsError}
        />
      )}
    >
      {section === 'announcements' ? (
        <PatientAnnouncementsPage feed={announcements} />
      ) : section === 'help' ? (
        <HelpPage questions={DOCTOR_HELP} contactNote="Send us a message about the app, an account or a problem." />
      ) : (
          <main className={styles.mainContainer}>
            {section === 'overview' && (
              <DoctorOverview
                doctorName={session.user.name}
                patients={patients}
                patientsLoading={patientsLoading}
                patientsError={patientsError}
                incoming={incoming}
                incomingLoading={incomingLoading}
                incomingError={incomingError}
                summary={summary}
                summaryLoading={summaryLoading}
                summaryError={summaryError}
                recentEntries={recentEntries}
                canCreatePatient={activeMemberships.length > 0}
                onNavigateSection={openSection}
                onAddNewPatient={openCreatePatient}
                onRetryPatients={() => void loadPatients()}
                onRetryIncoming={() => void loadIncoming()}
                onRetrySummary={() => void loadSummary()}
              />
            )}

            {section === 'insights' && <DoctorInsights />}

            {section === 'patients' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <h1 className="text-[21px] font-semibold text-[var(--doc-text)]">My Sparks</h1>
                    <span className="rounded-full border border-[var(--doc-border)] bg-white px-3 py-1 text-[12px] font-semibold tabular-nums text-[var(--doc-muted)]">
                      {patients.length}
                    </span>
                  </div>
                  <div className="flex rounded-xl border border-[var(--doc-border)] bg-white p-1">
                    <button
                      type="button"
                      onClick={() => setListTab('patients')}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-[13px] font-semibold transition ${
                        listTab === 'patients'
                          ? 'bg-[var(--doc-primary-soft)] text-[var(--doc-primary)]'
                          : 'text-[var(--doc-muted)] hover:text-[var(--doc-text)]'
                      }`}
                    >
                      <UsersIcon className="size-[14px]" />
                      Sparks
                    </button>
                    <button
                      type="button"
                      onClick={() => setListTab('create')}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-[13px] font-semibold transition ${
                        listTab === 'create'
                          ? 'bg-[var(--doc-primary-soft)] text-[var(--doc-primary)]'
                          : 'text-[var(--doc-muted)] hover:text-[var(--doc-text)]'
                      }`}
                    >
                      <PlusIcon className="size-[14px]" />
                      Create Spark
                    </button>
                  </div>
                </div>

                {listTab === 'create' && (
                  <section className={`${styles.card} p-6`}>
                    <div className="mx-auto w-full max-w-[420px]">
                      <h2 className="text-balance text-center text-[18px] font-semibold text-[var(--doc-text)]">
                        Create Spark
                      </h2>
                      {createError && (
                        <p className="mt-3 rounded-lg border border-[var(--doc-error-border)] bg-[var(--doc-error-bg)] px-3 py-2 text-[13px] font-medium text-[var(--doc-error-text)]">
                          {createError}
                        </p>
                      )}
                      <form onSubmit={onCreatePatient} className="mt-[21px] space-y-[21px]">
                        {activeMemberships.length > 1 ? (
                          <label className="block text-[13px] font-semibold text-[var(--doc-text)]">
                            Organisation
                            <select
                              className="mt-[8px] w-full rounded-[13px] border border-[var(--doc-border)] bg-white px-[13px] py-[13px] text-[13px] text-[var(--doc-text)]"
                              value={organizationId}
                              onChange={(e) => handleSelectOrganization(e.target.value)}
                              required
                            >
                              <option value="" disabled>
                                Select organisation
                              </option>
                              {activeMemberships.map((m) => (
                                <option key={m.organizationId} value={m.organizationId}>
                                  {m.organizationName}
                                  {m.isPrimary ? ' (primary)' : ''}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : activeMemberships.length === 1 ? (
                          <div className="rounded-[13px] border border-[var(--doc-primary-border)] bg-[var(--doc-primary-soft)] px-[13px] py-[13px]">
                            <p className="text-[12px] font-semibold uppercase text-[var(--doc-primary)]">
                              Organisation
                            </p>
                            <p className="mt-[4px] text-[15px] font-semibold text-[var(--doc-text)]">
                              {activeMemberships[0].organizationName}
                            </p>
                          </div>
                        ) : (
                          <p className="text-center text-[13px] font-medium text-[var(--doc-error-text)]">
                            Join an organisation before creating Sparks.
                          </p>
                        )}
                        <FloatingLabelInput label="Name" value={name} onChange={setName} required scale="golden" />
                        <FloatingLabelInput label="Email" type="email" value={email} onChange={setEmail} required scale="golden" />
                        <FloatingLabelInput label="Phone" type="tel" value={phone} onChange={setPhone} required scale="golden" />
                        <p className="text-[12px] text-pretty text-[var(--doc-muted)]">
                          We email the Spark a link to set their own password.
                        </p>
                        <button
                          type="submit"
                          disabled={saving || !organizationId}
                          className={`w-full ${styles.primaryBtn}`}
                        >
                          {saving
                            ? 'Creating…'
                            : 'Create Spark & send invitation'}
                        </button>
                      </form>
                    </div>
                  </section>
                )}

                {listTab === 'patients' && (
                  <section className={`${styles.card} p-4 sm:p-6`}>
                    {patientsError ? (
                      <div className="rounded-xl border border-[var(--doc-error-border)] bg-[var(--doc-error-bg)] p-4">
                        <p className="text-[13px] font-medium text-[var(--doc-error-text)]">
                          {patientsError}
                        </p>
                        <button
                          type="button"
                          onClick={() => void loadPatients()}
                          className={`${styles.secondaryBtn} mt-3`}
                        >
                          Retry
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="mb-[21px] flex items-center gap-[13px]">
                          {searchOpen ? (
                            <div className="min-w-0 flex-1">
                              <FloatingLabelInput
                                label="Search name, email, or phone"
                                value={searchQuery}
                                onChange={setSearchQuery}
                                autoFocus
                                scale="golden"
                              />
                            </div>
                          ) : (
                            <p className="min-w-0 flex-1 text-[13px] text-pretty text-[var(--doc-muted)]">
                              Open a Spark to prescribe, review progress, or manage care.
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (searchOpen) {
                                setSearchOpen(false);
                                setSearchQuery('');
                              } else {
                                setSearchOpen(true);
                              }
                            }}
                            className={`flex size-[34px] shrink-0 items-center justify-center rounded-[10px] border transition ${
                              searchOpen
                                ? 'border-[var(--doc-accent)] bg-[var(--doc-accent)] text-[var(--doc-on-accent)]'
                                : 'border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] text-[var(--doc-muted)]'
                            }`}
                            title={searchOpen ? 'Close search' : 'Search Sparks'}
                            aria-label={searchOpen ? 'Close search' : 'Search Sparks'}
                          >
                            {searchOpen ? <XIcon className="size-4" /> : <SearchIcon className="size-4" />}
                          </button>
                        </div>

                        {patientsLoading ? (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 animate-pulse">
                            <div className="h-[58px] rounded-xl bg-shell-hover" />
                            <div className="h-[58px] rounded-xl bg-shell-hover" />
                            <div className="h-[58px] rounded-xl bg-shell-hover" />
                            <div className="h-[58px] rounded-xl bg-shell-hover" />
                          </div>
                        ) : patients.length === 0 ? (
                          <div>
                            <p className="text-[13px] text-pretty text-[var(--doc-muted)]">No Sparks yet.</p>
                            <button
                              type="button"
                              onClick={() => setListTab('create')}
                              className={`mt-[13px] ${styles.primaryBtn}`}
                            >
                              Invite a Spark
                            </button>
                          </div>
                        ) : filteredPatients.length === 0 ? (
                          <div className="py-[34px] text-center">
                            <SearchIcon className="mx-auto mb-[8px] size-8 text-gray-300" />
                            <p className="text-[13px] font-semibold text-[var(--doc-text)]">No matches</p>
                            <p className="mt-[4px] text-[13px] text-[var(--doc-muted)]">
                              Nothing for &quot;{searchQuery}&quot;
                            </p>
                          </div>
                        ) : (
                          <AlphabetList names={filteredPatients.map((patient) => patient.name)}>
                          <ul className="grid grid-cols-1 gap-[10px] max-sm:gap-0 max-sm:divide-y max-sm:divide-[var(--doc-border)] sm:grid-cols-2">
                            {filteredPatients.map((patient) => (
                              <li key={patient.id} {...letterRow(patient.name)} className="min-w-0 rounded-xl">
                                <Link
                                  href={`/doctor/patients/${patient.id}`}
                                  className="group flex min-w-0 items-center gap-[13px] rounded-xl border border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] px-[13px] py-[13px] text-[13px] font-semibold text-[var(--doc-text)] transition max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:px-0 hover:border-[var(--doc-primary-border)] hover:bg-[var(--doc-primary-soft)]"
                                >
                                  <span
                                    aria-hidden
                                    className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-[var(--doc-accent)] text-[12px] font-bold uppercase text-[var(--doc-on-accent)]"
                                  >
                                    {patientInitials(patient.name)}
                                  </span>
                                  <span className="min-w-0 flex-1 truncate">{patient.name}</span>
                                  <ArrowRightIcon className="size-[14px] shrink-0 text-[var(--doc-muted-soft)] transition group-hover:text-[var(--doc-primary)]" />
                                </Link>
                              </li>
                            ))}
                          </ul>
                          </AlphabetList>
                        )}
                      </>
                    )}
                  </section>
                )}
              </div>
            )}

            {section === 'invitations' && (
              <DoctorInvitations canInvite={activeMemberships.length > 0} onInvite={openCreatePatient} />
            )}
            {section === 'prescriptions' && <DoctorPrescriptions />}
            {section === 'review' && <DoctorReview />}
            {section === 'sessions' && <DoctorRecentPractice />}
            {section === 'records' && <DoctorHospitalRecords />}
            {section === 'games' && <GamesGuide />}
            {section === 'clinics' && (
              <DoctorClinics selectedId={organizationId} onSelect={handleSelectOrganization} />
            )}

            {section === 'transfers' && (
              <div className="space-y-5">
                <h1 className="text-[21px] font-semibold text-[var(--doc-text)]">Transfers</h1>
                {incomingLoading ? (
                  <div className={`${styles.card} p-6 animate-pulse space-y-3`}>
                    <div className="h-5 w-40 rounded bg-slate-200/80" />
                    <div className="h-16 rounded-xl bg-shell-hover" />
                  </div>
                ) : incomingError ? (
                  <section className={`${styles.card} p-6`}>
                    <p className="text-[13px] font-medium text-[var(--doc-error-text)]">
                      {incomingError}
                    </p>
                    <button
                      type="button"
                      onClick={() => void loadIncoming()}
                      className={`${styles.secondaryBtn} mt-3`}
                    >
                      Retry
                    </button>
                  </section>
                ) : incoming.length === 0 ? (
                  <section className={`${styles.card} p-6`}>
                    <p className="text-[13px] text-pretty text-[var(--doc-muted)]">
                      No pending transfer requests.
                    </p>
                  </section>
                ) : (
                  <TransferQueue
                    incoming={incoming}
                    incomingBusy={incomingBusy}
                    onSettle={(id, accept) => void settleIncoming(id, accept)}
                  />
                )}
              </div>
            )}

            {section === 'analytics' && (
              <DoctorCaseloadAnalytics
                patients={patients}
                patientsLoading={patientsLoading}
                patientsError={patientsError}
                onRetryPatients={() => void loadPatients()}
              />
            )}

            {section === 'account' && (
              <div className="space-y-5">
                <h1 className="text-[21px] font-semibold text-[var(--doc-text)]">My profile</h1>
                <DoctorAccountCard session={session} />
              </div>
            )}
          </main>
      )}
    </DoctorShell>
  );
}

function TransferQueue({
  incoming,
  incomingBusy,
  onSettle,
}: {
  incoming: IncomingDocIdRequest[];
  incomingBusy: string | null;
  onSettle: (id: string, accept: boolean) => void;
}) {
  return (
    <section className={`${styles.card} space-y-[21px] p-4 sm:p-6`}>
      <div>
        <h2 className="text-balance text-[18px] font-semibold text-[var(--doc-text)]">
          Incoming requests
        </h2>
        <p className="mt-[8px] text-[13px] text-pretty text-[var(--doc-muted)]">
          Confirm or reject attach requests for your DocID.
        </p>
      </div>
      <ul className="max-sm:divide-y max-sm:divide-[var(--doc-border)] sm:space-y-[8px]">
        {incoming.map((request) => (
          <li
            key={request.id}
            className="flex flex-col gap-[13px] rounded-xl border border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] p-[13px] max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:px-0 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-[var(--doc-text)]">
                {request.patientName}
              </p>
              <p className="truncate text-[13px] text-[var(--doc-muted)]">
                {request.patientEmail}
                {request.source === 'change' ? ' · reassignment' : ' · new attach'}
              </p>
            </div>
            <div className="flex shrink-0 gap-[8px]">
              <button
                type="button"
                disabled={incomingBusy === request.id}
                onClick={() => onSettle(request.id, true)}
                className={styles.primaryBtn}
              >
                Confirm
              </button>
              <button
                type="button"
                disabled={incomingBusy === request.id}
                onClick={() => onSettle(request.id, false)}
                className={styles.secondaryBtn}
              >
                Reject
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
