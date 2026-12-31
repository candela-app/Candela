'use client';

import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { ApiError, api, practiceSummaryPath } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { Locked, OlderData, isOlder } from '@/components/super-admin/Loaded';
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
import { DoctorPatientInvitation } from '@/components/doctor/DoctorPatientInvitation';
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
import { Suspense, useEffect, useRef, useState } from 'react';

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

function lastSaved(summary: SavedPracticeSummary | null, failed: boolean) {
  if (failed) return { value: '—', text: 'Could not load the practice summary.' };
  const last = summary?.availability === 'recorded' ? summary.last : null;
  if (!last) return { value: '—', text: 'No practice yet.' };
  const parsed = new Date(last.recordedAt);
  const level = last.levelId && last.levelName !== last.gameName ? last.levelName : '';
  return {
    value: Number.isNaN(parsed.getTime())
      ? '—'
      : parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
    text: `Last played ${[last.gameName, level].filter(Boolean).join(', ')}`,
  };
}

const PAGE_SHADOW = 'shadow-[0_13px_34px_-13px_rgba(15,23,42,0.45)]';

function ProfileSkeleton() {
  return (
    <main className="mx-auto w-full max-w-[1184px] space-y-[34px] px-4 max-sm:space-y-4 pb-[34px] pt-[5px] max-sm:pt-4 lg:px-6" aria-busy>
      <div className="flex flex-wrap items-center justify-between gap-[13px]">
        <Skeleton className="h-[34px] w-[180px] rounded-[8px]" />
        <Skeleton className="h-[55px] w-full max-w-[480px] rounded-[13px] max-sm:h-10" />
      </div>
      <div className="grid gap-[21px] max-sm:gap-3 lg:grid-cols-[3fr_2fr]">
        <Skeleton className="h-[230px] w-full rounded-[13px]" />
        <Skeleton className="h-[230px] w-full rounded-[13px]" />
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

  const own = !loading && session?.user.role === 'doctor' && patientId ? `/api/doctors/me/patients/${patientId}` : null;
  const patientLoad = useLoad<PatientSummary>(own, { fallback: 'Failed to load Spark' });
  const practiceLoad = useLoad<SavedPracticeSummary>(own && practiceSummaryPath(undefined, patientId));
  const identityLoad = useLoad<PatientIdentityProfile>(own && `${own}/profile`);
  /** The plan after a change made here, until the page is opened again. */
  const [changed, setPatient] = useState<PatientSummary | null>(null);
  const patient = (changed?.id === patientId ? changed : patientLoad.data) ?? null;
  const [error, setError] = useState('');
  const practice = practiceLoad.data ?? null;
  const practiceLoading = practiceLoad.loading;
  const practiceFailed = !practice && !practiceLoading;
  const identityProfile = identityLoad.data ?? null;
  const identityLoading = identityLoad.loading;
  const [resendBusy, setResendBusy] = useState(false);
  const [inviteBanner, setInviteBanner] = useState<{ status: 'sent' | 'failed'; expiresAt: string | null } | null>(
    null,
  );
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

  useEffect(() => {
    if (!loading && session?.user.role !== 'doctor') router.replace('/');
  }, [loading, session, router]);

  useEffect(() => {
    setPatient(null);
    setError('');
  }, [patientId]);

  // Only once the server has confirmed that this Spark is still on the doctor's list.
  const openedId = patientLoad.updating || patientLoad.error ? undefined : patientLoad.data?.id;
  const doctorId = session?.user.id;
  useEffect(() => {
    if (doctorId && openedId) recordRecentlyViewedPatient(doctorId, openedId);
  }, [doctorId, openedId]);

  const prescribedCount = patient?.prescribedModuleIds.length ?? 0;
  const saved = practiceLoading
    ? { value: '…', text: 'Loading the last practice…' }
    : lastSaved(practice, practiceFailed);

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
        toast.success(`Invitation sent to ${patient.email}.`);
      } else {
        toast.error('The email could not be sent. Please try again later.');
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not resend invitation';
      toast.error(msg);
      // They may have joined in the meantime.
      void patientLoad.reload();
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
      {patientLoad.loading ? (
        <ProfileSkeleton />
      ) : (
      <main className="mx-auto w-full max-w-[1184px] space-y-[34px] px-4 max-sm:space-y-4 pb-[34px] pt-[5px] max-sm:pt-4 lg:px-6">
        {!patient && (
          <section className={`rounded-[13px] border border-shell-border bg-white p-[21px] text-center ${PAGE_SHADOW}`}>
            <h1 className="text-[21px] font-semibold text-shell-text">Spark not found</h1>
            <p className="mt-[8px] text-[13px] leading-[21px] text-shell-muted">
              {patientLoad.error || 'This Spark is not on your list.'}
            </p>
          </section>
        )}

        {patient && <OlderData load={patientLoad} />}
        {patient && (
          <PatientWorkspace
            planLocked={isOlder(patientLoad)}
            patient={patient}
            workspace={workspace}
            profileComplete={profileComplete}
            error={error}
            identityProfile={identityProfile}
            identityLoading={identityLoading}
            onRetryIdentity={() => void identityLoad.reload()}
            practiceLoading={practiceLoading}
            practice={practice}
            practiceFailed={practiceFailed}
            saved={saved}
            prescribedCount={prescribedCount}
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
  planLocked,
  patient,
  workspace,
  profileComplete,
  error,
  identityProfile,
  identityLoading,
  onRetryIdentity,
  practiceLoading,
  practice,
  practiceFailed,
  saved,
  prescribedCount,
  inviteBanner,
  resendBusy,
  openWorkspace,
  onResendInvitation,
  onToggleModule,
  onToggleLevel,
  onSetGamesPerDay,
}: {
  /** True until the newest plan is there. Each change sends the whole list of levels. */
  planLocked: boolean;
  patient: PatientSummary;
  workspace: WorkspacePane;
  profileComplete: boolean;
  error: string;
  identityProfile: PatientIdentityProfile | null;
  identityLoading: boolean;
  onRetryIdentity: () => void;
  practiceLoading: boolean;
  practice: SavedPracticeSummary | null;
  practiceFailed: boolean;
  saved: { value: string; text: string };
  prescribedCount: number;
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
          // Only while it can still be sent, and then first: nothing else happens before they join.
          ...(patient.accountActivated
            ? []
            : [{ id: 'invitation' as const, label: 'Invitation', icon: MailIcon, title: 'Invitation' }]),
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
            onRetry={onRetryIdentity}
            fallbackName={patient.name}
            lastPlayed={saved.text}
            stats={[
              { label: 'Last practice', value: saved.value, onClick: () => openWorkspace('sessions') },
              {
                label: 'Sessions',
                value: practiceLoading ? '…' : practiceFailed ? '—' : String(practice?.sessionCount ?? 0),
                onClick: () => openWorkspace('sessions'),
              },
              { label: 'Games in plan', value: String(prescribedCount), onClick: () => openWorkspace('prescription') },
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
              <Locked when={planLocked}>
              <DoctorPatientPrescribe
                patient={patient}
                onToggleModule={onToggleModule}
                onToggleLevel={onToggleLevel}
                onSetGamesPerDay={onSetGamesPerDay}
              />
              </Locked>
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
          <DoctorPatientInvitation patient={patient} sent={inviteBanner} busy={resendBusy} onSend={onResendInvitation} />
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
