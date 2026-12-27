'use client';

import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { ApiError, api, getPatientPracticeSummary } from '@/lib/api';
import { recordRecentlyViewedPatient } from '@/lib/doctor-recent-patients';
import {
  MODULE_LEVELS,
  canonicalizeDirectionSenseLevels,
  resolvedTimeZone,
  type PatientIdentityProfile,
  type PatientSummary,
  type SavedPracticeSummary,
  type TherapyModuleId,
} from '@candela/shared';
import { AdminHeader } from '@/components/admin/AdminHeader';
import { DoctorDashboardSkeleton } from '@/components/common/Skeleton';
import { DoctorShell } from '@/components/doctor/DoctorShell';
import { Skeleton } from '@/components/common/Skeleton';
import { DoctorPatientPrescribe } from '@/components/doctor/DoctorPatientPrescribe';
import { DoctorGameAnalytics } from '@/components/doctor/DoctorGameAnalytics';
import { DoctorPatientInsights } from '@/components/doctor/DoctorPatientInsights';
import { DoctorPatientSessions } from '@/components/doctor/DoctorPatientSessions';
import { DoctorPatientAssignments } from '@/components/doctor/DoctorPatientAssignments';
import { PatientRecords } from '@/components/records/PatientRecords';
import recordStyles from '@/components/records/records.module.css';
import { DoctorPatientIdentityPanel } from '@/components/profile/DoctorPatientIdentityPanel';
import {
  AnalyticsIcon,
  HistoryIcon,
  MailIcon,
  MonitorIcon,
  SlidersIcon,
  UserIcon,
  VerifiedBadgeIcon,
} from '@/components/icons/VectorIcons';
import { Lightbulb } from 'lucide-react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';

type WorkspacePane = 'overview' | 'analytics' | 'insights' | 'sessions' | 'prescription' | 'invitation' | 'devices';

function workspaceFromSearch(view: string | null): WorkspacePane {
  if (view === 'analytics') return 'analytics';
  if (view === 'insights') return 'insights';
  if (view === 'sessions') return 'sessions';
  if (view === 'prescription') return 'prescription';
  if (view === 'invitation') return 'invitation';
  if (view === 'devices') return 'devices';
  return 'overview';
}

function lastSavedCard(summary: SavedPracticeSummary | null, failed: boolean) {
  if (failed) return { value: '—', hint: 'Summary unavailable' };
  const last = summary?.availability === 'recorded' ? summary.last : null;
  if (!last) return { value: '—', hint: 'No session saved' };
  const parsed = new Date(last.recordedAt);
  const valid = !Number.isNaN(parsed.getTime());
  const time = valid ? parsed.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  const level = last.levelId ? last.levelName : '';
  return {
    value: valid ? parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—',
    hint: [last.gameName, level, time].filter(Boolean).join(' · '),
  };
}

const PAGE_SHADOW = 'shadow-[0_13px_34px_-13px_rgba(15,23,42,0.45)]';

function ProfileSkeleton() {
  return (
    <main className="mx-auto w-full max-w-[1184px] space-y-[34px] px-4 max-sm:space-y-4 pb-[34px] pt-[5px] max-sm:pt-4 lg:px-6" aria-busy>
      <div className="flex flex-wrap items-center justify-between gap-[13px]">
        <Skeleton className="h-[34px] w-[144px] rounded-[8px]" />
        <div className="flex shrink-0 flex-wrap items-center gap-[8px]">
          <Skeleton className="h-[55px] w-[55px] rounded-[13px]" />
          <Skeleton className="h-[55px] w-[55px] rounded-[13px]" />
          <Skeleton className="h-[55px] w-[55px] rounded-[13px]" />
          <Skeleton className="h-[55px] w-[55px] rounded-[13px]" />
        </div>
      </div>

      <div className="space-y-[21px]">
        <div className={`rounded-[13px] border border-shell-border bg-white p-[21px] ${PAGE_SHADOW}`}>
          <div className="flex flex-col gap-[21px] lg:flex-row lg:items-stretch lg:justify-between">
            <div className="flex flex-col gap-[21px] sm:flex-row sm:items-start">
              <Skeleton className="mx-auto h-[330px] w-full max-w-none shrink-0 rounded-[13px] sm:mx-0 sm:aspect-[2/3] sm:h-auto sm:w-[220px] sm:max-w-[220px]" />
              <div className="min-w-0 flex-1 space-y-[13px]">
                <Skeleton className="h-[34px] w-[200px] rounded-[8px]" />
                <div className="flex gap-[8px]">
                  <Skeleton className="h-[24px] w-[72px] rounded-full" />
                  <Skeleton className="h-[24px] w-[72px] rounded-full" />
                  <Skeleton className="h-[24px] w-[72px] rounded-full" />
                </div>
              </div>
            </div>
            <div className="mx-auto grid w-full max-w-[377px] gap-[21px] sm:mx-0 lg:w-[377px] lg:shrink-0">
              <Skeleton className="h-full min-h-[89px] w-full rounded-[13px]" />
              <Skeleton className="h-full min-h-[89px] w-full rounded-[13px]" />
              <Skeleton className="h-full min-h-[89px] w-full rounded-[13px]" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-[21px] sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, group) => (
            <div
              key={group}
              className={`min-w-0 space-y-[8px] rounded-[13px] border border-shell-border bg-white p-[21px] ${PAGE_SHADOW}`}
            >
              <Skeleton className="h-[13px] w-[89px]" />
              {Array.from({ length: 4 }).map((__, i) => (
                <div key={i} className="flex items-center justify-between gap-[13px] py-[8px]">
                  <Skeleton className="h-[13px] w-[72px]" />
                  <Skeleton className="h-[13px] w-[89px]" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

function goToPreviousPage(router: ReturnType<typeof useRouter>) {
  if (typeof window !== 'undefined' && window.history.length > 1) {
    router.back();
    return;
  }
  router.push('/doctor');
}

export default function DoctorPatientProfilePage() {
  return (
    <Suspense fallback={<DoctorDashboardSkeleton />}>
      <DoctorPatientProfile />
    </Suspense>
  );
}

function DoctorPatientProfile() {
  const router = useRouter();
  const params = useParams<{ patientId: string }>();
  const searchParams = useSearchParams();
  const { session, loading } = useAuth();
  const toast = useToast();
  const patientId = params.patientId;

  const [patient, setPatient] = useState<PatientSummary | null>(null);
  const [error, setError] = useState('');
  const [dataLoading, setDataLoading] = useState(true);
  const loadToken = useRef(0);
  const [practice, setPractice] = useState<SavedPracticeSummary | null>(null);
  const [practiceFailed, setPracticeFailed] = useState(false);
  const [practiceLoading, setPracticeLoading] = useState(true);
  const [identityLoading, setIdentityLoading] = useState(true);
  const [resendBusy, setResendBusy] = useState(false);
  const [inviteBanner, setInviteBanner] = useState<{ status: 'sent' | 'failed'; expiresAt: string | null } | null>(
    null,
  );
  const [identityProfile, setIdentityProfile] = useState<PatientIdentityProfile | null>(null);
  const profileComplete = identityProfile?.completion.profileComplete ?? false;

  const workspace = workspaceFromSearch(searchParams.get('view'));

  const openWorkspace = (pane: WorkspacePane) => {
    if (!patientId) return;
    if (pane === 'overview') {
      router.push(`/doctor/patients/${patientId}`);
      return;
    }
    router.push(`/doctor/patients/${patientId}?view=${pane}`);
  };

  useEffect(() => {
    const invite = searchParams.get('invite');
    if (invite !== 'sent' && invite !== 'failed') return;
    const expires = searchParams.get('expires');
    setInviteBanner({ status: invite, expiresAt: expires });
    router.replace(`/doctor/patients/${patientId}?view=invitation`);
  }, [searchParams, patientId, router]);

  const load = useCallback(async () => {
    if (!patientId) {
      throw new ApiError(404, 'Spark not found');
    }
    const token = ++loadToken.current;
    setError('');
    setPractice(null);
    setPracticeFailed(false);
    setIdentityProfile(null);
    setPracticeLoading(true);
    setIdentityLoading(true);

    const patientPromise = api<PatientSummary>(`/api/doctors/me/patients/${patientId}`);
    const practicePromise = getPatientPracticeSummary(patientId)
      .then((value) => ({ value, failed: false as const }))
      .catch(() => ({ value: null, failed: true as const }));
    const identityPromise = api<PatientIdentityProfile>(
      `/api/doctors/me/patients/${patientId}/profile`,
    ).catch(() => null);

    // Paint shell as soon as the patient summary is ready.
    const next = await patientPromise;
    if (loadToken.current !== token) return;
    if (session?.user.id) {
      recordRecentlyViewedPatient(session.user.id, next.id);
    }
    setPatient(next);
    setDataLoading(false);

    // Settle identity and practice independently so chips are not blocked by summary.
    void identityPromise.then((identity) => {
      if (loadToken.current !== token) return;
      setIdentityProfile(identity);
      setIdentityLoading(false);
    });
    void practicePromise.then((summary) => {
      if (loadToken.current !== token) return;
      setPractice(summary.value);
      setPracticeFailed(summary.failed);
      setPracticeLoading(false);
    });
  }, [patientId]);

  useEffect(() => {
    if (loading) {
      return;
    }
    if (!session || session.user.role !== 'doctor') {
      router.replace('/');
      return;
    }
    let cancelled = false;
    setDataLoading(true);
    setPracticeLoading(true);
    setIdentityLoading(true);
    load().catch((err) => {
      if (cancelled) return;
      setPatient(null);
      setIdentityProfile(null);
      setPractice(null);
      setPracticeFailed(false);
      setError(err instanceof ApiError ? err.message : 'Failed to load Spark');
      setDataLoading(false);
      setPracticeLoading(false);
      setIdentityLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [loading, session, router, load]);

  const prescribedCount = patient?.prescribedModuleIds.length ?? 0;
  const saved = practiceLoading
    ? { value: '…', hint: 'Loading practice summary' }
    : lastSavedCard(practice, practiceFailed);

  const assignedLevelCount = useMemo(() => {
    if (!patient) return 0;
    return Object.values(patient.prescribedLevels || {}).reduce((sum, levels) => sum + levels.length, 0);
  }, [patient]);

  async function onResendInvitation() {
    if (!patient) return;
    setResendBusy(true);
    setError('');
    try {
      const result = await api<{ emailSent: boolean; expiresAt: string }>(
        `/api/doctors/me/patients/${patient.id}/invitations/resend`,
        { method: 'POST' },
      );
      setInviteBanner({
        status: result.emailSent ? 'sent' : 'failed',
        expiresAt: result.expiresAt,
      });
      if (result.emailSent) {
        toast.success(
          `Invitation resent to ${patient.email} (expires ${new Date(result.expiresAt).toLocaleString('en-GB')}).`,
        );
      } else {
        toast.error('Invitation was renewed, but the email could not be sent. Try again shortly.');
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not resend invitation';
      setError(msg);
      toast.error(msg);
    } finally {
      setResendBusy(false);
    }
  }

  async function toggleModule(moduleId: TherapyModuleId, enabled: boolean) {
    if (!patient) {
      return;
    }
    const previousIds = patient.prescribedModuleIds;
    const previousLevels = { ...patient.prescribedLevels };
    const defaultLevels = enabled ? MODULE_LEVELS[moduleId]?.map((l) => l.id) || [] : [];
    setError('');

    setPatient({
      ...patient,
      prescribedModuleIds: enabled
        ? Array.from(new Set([...patient.prescribedModuleIds, moduleId]))
        : patient.prescribedModuleIds.filter((id) => id !== moduleId),
      prescribedLevels: enabled
        ? { ...patient.prescribedLevels, [moduleId]: defaultLevels }
        : Object.fromEntries(Object.entries(patient.prescribedLevels || {}).filter(([id]) => id !== moduleId)),
    });

    try {
      const updated = enabled
        ? await api<PatientSummary>(`/api/doctors/me/patients/${patient.id}/prescriptions`, {
            method: 'POST',
            body: JSON.stringify({ moduleId, levels: defaultLevels }),
          })
        : await api<PatientSummary>(
            `/api/doctors/me/patients/${patient.id}/prescriptions/${moduleId}`,
            { method: 'DELETE' },
          );
      setPatient(updated);
      toast.success(enabled ? `Prescribed module for ${patient.name}` : `Removed module for ${patient.name}`);
    } catch (err) {
      setPatient({ ...patient, prescribedModuleIds: previousIds, prescribedLevels: previousLevels });
      const msg = err instanceof ApiError ? err.message : 'Could not update prescription';
      setError(msg);
      toast.error(msg);
    }
  }

  async function setGamesPerDay(gamesPerDay: number) {
    if (!patient) return;
    setError('');
    try {
      setPatient(
        await api<PatientSummary>(`/api/doctors/me/patients/${patient.id}/games-per-day`, {
          method: 'PUT',
          body: JSON.stringify({ gamesPerDay }),
        }),
      );
      toast.success(`${patient.name} now gets ${gamesPerDay} ${gamesPerDay === 1 ? 'game' : 'games'} a day.`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not change the games a day';
      setError(msg);
      toast.error(msg);
    }
  }

  async function toggleLevel(moduleId: TherapyModuleId, levelId: string, enabled: boolean) {
    if (!patient) {
      return;
    }
    const currentLevels =
      moduleId === 'direction_sense'
        ? canonicalizeDirectionSenseLevels(patient.prescribedLevels?.[moduleId] || [])
        : patient.prescribedLevels?.[moduleId] || [];
    const newLevels = enabled
      ? Array.from(new Set([...currentLevels, levelId]))
      : currentLevels.filter((id) => id !== levelId);
    const previousLevels = { ...patient.prescribedLevels };
    setError('');

    setPatient({
      ...patient,
      prescribedLevels: {
        ...patient.prescribedLevels,
        [moduleId]: newLevels,
      },
    });

    try {
      const updated = await api<PatientSummary>(`/api/doctors/me/patients/${patient.id}/prescriptions`, {
        method: 'POST',
        body: JSON.stringify({ moduleId, levels: newLevels }),
      });
      setPatient(updated);
      toast.success(`Updated levels for ${patient.name}`);
    } catch (err) {
      setPatient({ ...patient, prescribedLevels: previousLevels });
      const msg = err instanceof ApiError ? err.message : 'Could not update level';
      setError(msg);
      toast.error(msg);
    }
  }

  if (loading || !session || session.user.role !== 'doctor') return <DoctorDashboardSkeleton />;

  return (
    <DoctorShell
      session={session}
      active="patients"
      header={(nav) => <AdminHeader {...nav} onBack={() => goToPreviousPage(router)} />}
    >
      {dataLoading ? (
        <ProfileSkeleton />
      ) : (
      <main className="mx-auto w-full max-w-[1184px] space-y-[34px] px-4 max-sm:space-y-4 pb-[34px] pt-[5px] max-sm:pt-4 lg:px-6">
        {!patient && (
          <section className={`rounded-[13px] border border-shell-border bg-white p-[21px] text-center ${PAGE_SHADOW}`}>
            <h1 className="text-[21px] font-semibold text-shell-text">Spark not found</h1>
            <p className="mt-[8px] text-[13px] leading-[21px] text-shell-muted">
              {error || 'This Spark is not on your list.'}
            </p>
          </section>
        )}

        {patient && patient.id === patientId && (
          <PatientWorkspace
            patient={patient}
            workspace={workspace}
            profileComplete={profileComplete}
            error={error}
            identityProfile={identityProfile}
            identityLoading={identityLoading}
            practiceLoading={practiceLoading}
            practice={practice}
            practiceFailed={practiceFailed}
            saved={saved}
            prescribedCount={prescribedCount}
            assignedLevelCount={assignedLevelCount}
            inviteBanner={inviteBanner}
            resendBusy={resendBusy}
            openWorkspace={openWorkspace}
            onResendInvitation={() => void onResendInvitation()}
            onToggleModule={(moduleId, enabled) => void toggleModule(moduleId, enabled)}
            onSetGamesPerDay={(gamesPerDay) => void setGamesPerDay(gamesPerDay)}
            onToggleLevel={(moduleId, levelId, enabled) => void toggleLevel(moduleId, levelId, enabled)}
          />
        )}
      </main>
      )}
    </DoctorShell>
  );
}

function PatientWorkspace({
  patient,
  workspace,
  profileComplete,
  error,
  identityProfile,
  identityLoading,
  practiceLoading,
  practice,
  practiceFailed,
  saved,
  prescribedCount,
  assignedLevelCount,
  inviteBanner,
  resendBusy,
  openWorkspace,
  onResendInvitation,
  onToggleModule,
  onToggleLevel,
  onSetGamesPerDay,
}: {
  patient: PatientSummary;
  workspace: WorkspacePane;
  profileComplete: boolean;
  error: string;
  identityProfile: PatientIdentityProfile | null;
  identityLoading: boolean;
  practiceLoading: boolean;
  practice: SavedPracticeSummary | null;
  practiceFailed: boolean;
  saved: { value: string; hint: string };
  prescribedCount: number;
  assignedLevelCount: number;
  inviteBanner: { status: 'sent' | 'failed'; expiresAt: string | null } | null;
  resendBusy: boolean;
  openWorkspace: (pane: WorkspacePane) => void;
  onResendInvitation: () => void;
  onToggleModule: (moduleId: TherapyModuleId, enabled: boolean) => void;
  onToggleLevel: (moduleId: TherapyModuleId, levelId: string, enabled: boolean) => void;
  onSetGamesPerDay: (gamesPerDay: number) => void;
}) {
  const analyticsStart = useSearchParams();
  const [prescriptionView, setPrescriptionView] = useState<'prescribe' | 'history'>('prescribe');
  const tabsRef = useRef<HTMLDivElement>(null);

  // On phones the tabs are one row that scrolls sideways, so the open one is brought into view.
  useEffect(() => {
    const row = tabsRef.current;
    const open = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && open) row.scrollLeft = open.offsetLeft - row.offsetLeft - (row.clientWidth - open.offsetWidth) / 2;
  }, [workspace]);

  const workspaceActions = (
    <>
      {(
        [
          {
            id: 'overview' as const,
            label: 'Overview',
            icon: UserIcon,
            title: 'Overview',
          },
          {
            id: 'analytics' as const,
            label: 'Analytics',
            icon: AnalyticsIcon,
            title: 'Session analytics',
          },
          {
            id: 'insights' as const,
            label: 'Insights',
            icon: Lightbulb,
            title: 'Practice habits and progress',
          },
          {
            id: 'sessions' as const,
            label: 'Sessions',
            icon: HistoryIcon,
            title: 'Session history',
          },
          {
            id: 'prescription' as const,
            label: 'Prescription',
            icon: SlidersIcon,
            title: 'Prescribed modules',
          },
          {
            id: 'invitation' as const,
            label: 'Invitation',
            icon: MailIcon,
            title: 'Resend invitation',
          },
          {
            id: 'devices' as const,
            label: 'Devices',
            icon: MonitorIcon,
            title: 'Results from hospital devices',
          },
        ] as const
      ).map((item) => {
        const active = workspace === item.id;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => openWorkspace(active ? 'overview' : item.id)}
            title={active && item.id !== 'overview' ? 'Back to overview' : item.title}
            aria-label={active && item.id !== 'overview' ? 'Back to overview' : item.title}
            aria-current={active ? 'page' : undefined}
            className={`inline-flex h-[55px] min-w-[55px] cursor-pointer items-center justify-center gap-[8px] rounded-[13px] border px-[13px] text-[13px] font-semibold leading-none transition max-sm:h-10 max-sm:min-w-0 max-sm:shrink-0 max-sm:rounded-full ${
              item.id === 'overview' ? 'sm:hidden' : ''
            } ${
              active
                ? 'border-brand-border bg-brand-soft text-brand'
                : 'border-shell-border bg-white text-shell-text hover:border-brand-border'
            }`}
          >
            <Icon className="size-[13px] shrink-0 text-brand" aria-hidden />
            {item.label}
          </button>
        );
      })}
    </>
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-[13px]">
        <button
          type="button"
          onClick={() => openWorkspace('overview')}
          className="flex items-center gap-[8px] text-left"
          title="Back to overview"
        >
          <h1 className="text-[34px] font-semibold leading-none max-sm:text-[24px] max-sm:leading-tight text-shell-text">{patient.name}</h1>
          {profileComplete ? (
            <VerifiedBadgeIcon
              className="size-[21px] shrink-0 text-brand"
              aria-label="Profile complete"
            />
          ) : null}
        </button>
        <div
          ref={tabsRef}
          className="flex shrink-0 flex-wrap items-center gap-[8px] max-sm:-mx-4 max-sm:w-[calc(100%+2rem)] max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:px-4 max-sm:[scrollbar-width:none] max-sm:[&::-webkit-scrollbar]:hidden"
        >
          {workspaceActions}
        </div>
      </div>

      {error ? <p className="text-[13px] font-medium leading-[21px] text-red-600">{error}</p> : null}

      <section className="space-y-[21px]">
        {workspace === 'overview' ? (
          <DoctorPatientIdentityPanel
            patientId={patient.id}
            profile={identityProfile}
            profileLoading={identityLoading}
            fallbackName={patient.name}
            stats={[
              {
                label: 'Saved sessions',
                value: practiceLoading
                  ? '…'
                  : practiceFailed
                    ? '—'
                    : String(practice?.sessionCount ?? 0),
                hint: practiceLoading
                  ? 'Loading practice summary'
                  : practiceFailed
                    ? 'Summary unavailable'
                    : practice?.availability === 'recorded'
                      ? 'Saved sessions'
                      : 'No session saved',
                index: 0,
              },
              {
                label: 'Last saved',
                value: saved.value,
                hint: saved.hint,
                index: 1,
              },
              {
                label: 'Prescribed',
                value: String(prescribedCount),
                hint:
                  prescribedCount === 1
                    ? '1 activity'
                    : `${prescribedCount} activities${
                        assignedLevelCount ? ` · ${assignedLevelCount} levels` : ''
                      }`,
                index: 2,
                onClick: () => openWorkspace('prescription'),
              },
            ]}
          />
        ) : null}

        {workspace === 'analytics' ? (
          <DoctorGameAnalytics
            key={analyticsStart.toString()}
            patientId={patient.id}
            patientName={patient.name}
            start={{
              gameId: analyticsStart.get('game'),
              levelId: analyticsStart.get('level'),
              days: analyticsStart.get('days'),
            }}
          />
        ) : null}

        {workspace === 'insights' ? <DoctorPatientInsights patientId={patient.id} patientName={patient.name} /> : null}

        {workspace === 'sessions' ? (
          <DoctorPatientSessions patientId={patient.id} patientName={patient.name} />
        ) : null}

        {workspace === 'prescription' ? (
          <div className={`space-y-5 rounded-[13px] border border-shell-border bg-white p-[21px] ${PAGE_SHADOW} max-sm:border-0 max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none`}>
            <div role="tablist" aria-label="Prescription sections" className="flex gap-1 border-b border-shell-border">
              <button
                type="button"
                role="tab"
                aria-selected={prescriptionView === 'prescribe'}
                aria-controls="patient-prescribe-panel"
                onClick={() => setPrescriptionView('prescribe')}
                className={`-mb-px cursor-pointer border-b-2 px-4 py-3 text-[13px] font-semibold transition-colors ${
                  prescriptionView === 'prescribe'
                    ? 'border-brand text-brand'
                    : 'border-transparent text-shell-muted hover:text-shell-text'
                }`}
              >
                Prescribe
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={prescriptionView === 'history'}
                aria-controls="patient-prescription-history-panel"
                onClick={() => setPrescriptionView('history')}
                className={`-mb-px cursor-pointer border-b-2 px-4 py-3 text-[13px] font-semibold transition-colors ${
                  prescriptionView === 'history'
                    ? 'border-brand text-brand'
                    : 'border-transparent text-shell-muted hover:text-shell-text'
                }`}
              >
                History
              </button>
            </div>
            <div
              id="patient-prescribe-panel"
              role="tabpanel"
              hidden={prescriptionView !== 'prescribe'}
            >
              <DoctorPatientPrescribe
                patient={patient}
                onToggleModule={onToggleModule}
                onToggleLevel={onToggleLevel}
                onSetGamesPerDay={onSetGamesPerDay}
              />
            </div>
            <div
              id="patient-prescription-history-panel"
              role="tabpanel"
              hidden={prescriptionView !== 'history'}
            >
              <DoctorPatientAssignments
                patientId={patient.id}
                timeZone={resolvedTimeZone()}
                open={prescriptionView === 'history'}
              />
            </div>
          </div>
        ) : null}

        {workspace === 'invitation' ? (
          <div className={`space-y-[13px] rounded-[13px] border border-shell-border bg-white p-[21px] ${PAGE_SHADOW} max-sm:p-4 max-sm:shadow-none`}>
            <div>
              <h2 className="text-[21px] font-semibold text-shell-text">Invitation</h2>
              <p className="mt-[8px] text-[13px] leading-[21px] text-shell-muted">
                Resend only works before the Spark activates their account. They set their own
                password from the email link.
              </p>
            </div>
            {inviteBanner ? (
              <div
                className={`rounded-[13px] border px-[13px] py-[13px] text-[13px] leading-[21px] ${
                  inviteBanner.status === 'sent'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                {inviteBanner.status === 'sent' ? (
                  <p>
                    Invitation email sent
                    {inviteBanner.expiresAt
                      ? ` · expires ${new Date(inviteBanner.expiresAt).toLocaleString('en-GB')}`
                      : ''}
                    .
                  </p>
                ) : (
                  <p>
                    Invitation email could not be sent
                    {inviteBanner.expiresAt
                      ? ` (link expires ${new Date(inviteBanner.expiresAt).toLocaleString('en-GB')})`
                      : ''}
                    .
                  </p>
                )}
              </div>
            ) : null}
            <button
              type="button"
              onClick={onResendInvitation}
              disabled={resendBusy}
              className="cursor-pointer rounded-[13px] bg-brand px-[21px] py-[13px] text-[13px] font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
            >
              {resendBusy ? 'Resending…' : 'Resend invitation'}
            </button>
          </div>
        ) : null}

        {workspace === 'devices' ? (
          <div className={recordStyles.standalone}>
            <PatientRecords key={patient.id} patientId={patient.id} patientName={patient.name} />
          </div>
        ) : null}
      </section>
    </>
  );
}
