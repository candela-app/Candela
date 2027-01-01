'use client';

import Link from 'next/link';
import { ChevronRight, UserPlus } from 'lucide-react';
import type { DoctorCaseload, DoctorDashboardSummary, IncomingDocIdRequest, PatientSummary } from '@candela/shared';
import { PATIENTS_DETAIL, PracticeChart } from '@/components/super-admin/PracticeChart';
import { useLoad } from '@/lib/use-load';
import { Caseload, ReviewList, caseloadPath, patientsToReview } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';
import glass from './GlassPanel.module.css';
import { doctorPath } from './sections';
import { Flames, GlassLight, flamePicture } from './SparkFlames';

/** Rows shown before "See all". */
const REVIEW_SHOWN = 3;

const STRIP =
  'mx-2 mb-2 flex items-center gap-3 px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

/** The doctor's overview on a phone: who is waiting, who needs a look, and the way to invite someone. */
export function DoctorPhoneHome({
  patients,
  patientsLoading,
  patientsError,
  summary,
  incoming,
  incomingLoading,
  incomingError,
  canCreatePatient,
  clinicsLoading,
  onAddNewPatient,
}: {
  patients: PatientSummary[];
  patientsLoading: boolean;
  patientsError: string;
  summary: DoctorDashboardSummary | null;
  incoming: IncomingDocIdRequest[];
  incomingLoading: boolean;
  incomingError: string;
  canCreatePatient: boolean;
  clinicsLoading: boolean;
  onAddNewPatient: () => void;
}) {
  const caseload = useLoad<DoctorCaseload>(caseloadPath()).data;
  const known = !patientsLoading && !patientsError ? patients.length : null;
  const total = caseload?.patients.length ?? summary?.assignedPatientCount ?? known;
  const practised = caseload?.patients.filter((patient) => patient.sessionsLast7Days > 0).length ?? null;

  const picture = flamePicture(total ?? 0, practised);

  const invite = (
    <button
      type="button"
      onClick={onAddNewPatient}
      disabled={!canCreatePatient}
      className={`${styles.primaryBtn} min-h-[50px] w-full !text-[15px]`}
    >
      <UserPlus className="size-[18px] shrink-0" />
      <span>
        Invite a Spark
        {canCreatePatient || clinicsLoading ? null : (
          <span className="block text-[11px] font-medium">You need an active clinic first</span>
        )}
      </span>
    </button>
  );

  return (
    <div className="space-y-3 sm:hidden">
      <section aria-label="Your Sparks" className={glass.panel}>
        <GlassLight picture={picture} />
        <Link
          href={doctorPath('patients')}
          className="flex h-[148px] items-center gap-3 pl-5 pr-3 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
        >
          <span className="shrink-0 whitespace-nowrap">
            <span
              className={`block font-semibold tabular-nums ${total !== null && total > 999 ? 'text-[44px]' : 'text-[60px]'} leading-[64px]`}
            >
              {total ?? (patientsLoading ? '…' : '—')}
            </span>
            <span className="block text-[15px] font-semibold leading-5">Total Sparks</span>
            <span className="mt-0.5 block min-h-[18px] text-[13px] leading-[18px] text-[#f3d28c]">
              {practised === null || total === 0 ? '' : `${practised} practised this week`}
            </span>
          </span>
          <Flames picture={picture} />
        </Link>
        <Transfers incoming={incoming} loading={incomingLoading} error={incomingError} />
      </section>

      <Caseload>
        {({ patients: all, days }) => {
          const review = patientsToReview(all);
          return (
            <div className="space-y-3">
              <section className={`${styles.card} px-4 pb-1 pt-2`}>
                <div className="flex min-h-[40px] items-center justify-between gap-2">
                  <h2 className="text-[16px] font-semibold">
                    Sparks to review
                    {review.length > 0 ? (
                      <span className="ml-2 font-medium tabular-nums text-[var(--doc-muted)]">{review.length}</span>
                    ) : null}
                  </h2>
                  {review.length > REVIEW_SHOWN ? (
                    <Link
                      href={doctorPath('review')}
                      aria-label="See all Sparks to review"
                      className="-mr-2 flex min-h-[40px] items-center rounded-lg px-2 text-[13px] font-semibold text-[var(--doc-primary)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
                    >
                      See all
                    </Link>
                  ) : null}
                </div>
                {review.length > 0 ? (
                  <ReviewList short items={review.slice(0, REVIEW_SHOWN)} />
                ) : (
                  <p className="pb-3 text-[14px] text-[var(--doc-muted)]">
                    {all.length > 0 ? 'All your Sparks are on track.' : 'Invite your first Spark to begin.'}
                  </p>
                )}
              </section>
              {invite}
              {days.some((day) => day.sessions > 0) ? (
                <section className={`${styles.card} px-4 pb-3 pt-3`}>
                  <h2 className="text-[14px] font-semibold">Practice in the last 30 days</h2>
                  <PracticeChart low days={days} detail={PATIENTS_DETAIL} />
                </section>
              ) : null}
            </div>
          );
        }}
      </Caseload>
      {caseload ? null : invite}
    </div>
  );
}

function Transfers({ incoming, loading, error }: { incoming: IncomingDocIdRequest[]; loading: boolean; error: string }) {
  if (incoming.length === 0) {
    return (
      <Link href={doctorPath('transfers')} className={`${STRIP} ${glass.pane} min-h-[44px] text-[13px]`}>
        <span className="flex-1">
          {loading ? 'Checking for transfers…' : error ? 'We could not check for transfers' : 'No transfers waiting'}
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0" />
      </Link>
    );
  }
  const others = incoming.length - 1;
  return (
    <Link
      href={doctorPath('transfers')}
      className={`${STRIP} ${glass.pane} ${glass.paneWaiting} min-h-[60px] py-2 text-[var(--doc-text)]`}
    >
      <span className="min-w-[22px] text-center text-[28px] font-semibold leading-9 tabular-nums text-[var(--doc-primary)]">
        {incoming.length}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold leading-5">{others > 0 ? 'Waiting transfers' : 'Waiting transfer'}</span>
        <span className="flex gap-1 text-[13px] leading-[18px] text-[var(--doc-muted)]">
          <span className="truncate">{incoming[0].patientName}</span>{' '}
          <span className="shrink-0">{others > 0 ? `and ${others} more` : 'wants to join you'}</span>
        </span>
      </span>
      <ChevronRight aria-hidden className="size-[18px] shrink-0 text-[var(--doc-primary)]" />
    </Link>
  );
}
