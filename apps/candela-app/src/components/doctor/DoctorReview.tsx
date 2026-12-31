'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, ChevronRight, CirclePause, CirclePlay, Plus, Target, TrendingDown, type LucideIcon } from 'lucide-react';
import {
  DAY_MS,
  REVIEW_REASONS,
  daysWithoutPractice,
  type CaseloadPatient,
  type DoctorCaseload,
  type ReviewReason,
} from '@candela/shared';
import { initials } from '@/components/admin/admin-types';
import { LoadedPart } from '@/components/super-admin/Loaded';
import { useLoad } from '@/lib/use-load';
import { REVIEW_VIEW, caseloadPath, gameAndLevel, patientPath, patientsToReview } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';

/** The most Sparks a group shows before "Show all". */
const GROUP_SHOWN = 5;

const ICON: Record<ReviewReason, LucideIcon> = {
  no_games: Plus,
  stopped: CirclePause,
  slowing: TrendingDown,
  accuracy: Target,
  not_started: CirclePlay,
};

/** These Sparks are not practising at all until someone acts. */
const PRESSING: ReviewReason[] = ['no_games', 'stopped'];

/** The Sparks a doctor may want to look at, in groups by what they need. Most urgent group first. */
export function DoctorReview() {
  const load = useLoad<DoctorCaseload>(useMemo(caseloadPath, []), { keepPrevious: true });
  const total = load.data ? patientsToReview(load.data.patients).length : 0;
  return (
    <>
      <div>
        <h1 className="text-[21px] font-semibold">
          Sparks to review
          {total > 0 ? <span className="font-medium tabular-nums text-[var(--doc-muted)]"> {total}</span> : null}
        </h1>
        <p className="mt-0.5 text-[13px] text-[var(--doc-muted)] max-sm:hidden">
          People who may need a message, new games or a closer look.
        </p>
      </div>
      <LoadedPart load={load}>{({ patients }) => <Groups patients={patients} />}</LoadedPart>
    </>
  );
}

function Groups({ patients }: { patients: CaseloadPatient[] }) {
  const items = patientsToReview(patients);
  if (items.length === 0) return <Nobody joined={patients.some((patient) => patient.accountActivated || patient.lastPracticeAt)} />;
  const now = new Date();
  return (
    <>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {REVIEW_REASONS.map(({ value, label, help }) => {
          const group = items.filter(({ reason }) => reason === value).map(({ patient }) => patient);
          return group.length > 0 ? (
            <Group
              key={value}
              reason={value}
              label={label}
              help={help}
              patients={group.sort((a, b) => weight(b, value, now) - weight(a, value, now))}
              now={now}
            />
          ) : null;
        })}
      </div>
      <p className="text-[12px] text-[var(--doc-muted)]">This is about practice, not a medical result.</p>
    </>
  );
}

function Group({
  reason,
  label,
  help,
  patients,
  now,
}: {
  reason: ReviewReason;
  label: string;
  help: string;
  patients: CaseloadPatient[];
  now: Date;
}) {
  const [all, setAll] = useState(false);
  const Icon = ICON[reason];
  const headingId = `review-${reason}`;
  return (
    <section aria-labelledby={headingId} className={`${styles.card} px-4 pb-1.5 pt-4 sm:px-5`}>
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className={`flex size-8 shrink-0 items-center justify-center rounded-full ${
            PRESSING.includes(reason)
              ? 'bg-[var(--doc-warning-bg)] text-[var(--doc-warning-text)]'
              : 'bg-[var(--doc-primary-soft)] text-[var(--doc-primary)]'
          }`}
        >
          <Icon className="size-[17px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className="text-[15px] font-semibold leading-5">
            {label}
          </h2>
          <p className="text-pretty text-[12px] leading-4 text-[var(--doc-muted)] max-sm:hidden">{help}</p>
        </div>
        <span className="text-[15px] font-semibold tabular-nums">{patients.length}</span>
      </div>
      <ul className="mt-2 divide-y divide-[var(--doc-border)]">
        {(all ? patients : patients.slice(0, GROUP_SHOWN)).map((patient) => (
          <li key={patient.id}>
            <Link
              href={patientPath(patient.id, REVIEW_VIEW[reason])}
              className={`${styles.rowLink} flex min-h-[52px] items-center gap-3 py-2`}
            >
              <span
                aria-hidden
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--doc-primary-soft)] text-[11px] font-semibold text-[var(--doc-primary)]"
              >
                {initials(patient.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[14px] font-medium leading-5">{patient.name}</span>
                {reason === 'accuracy' ? (
                  <span className="block text-[12px] leading-4 text-[var(--doc-muted)]">
                    {gameAndLevel(patient.accuracyDrop!.gameId, patient.accuracyDrop!.levelId)}
                  </span>
                ) : null}
              </span>
              <Fact patient={patient} reason={reason} now={now} />
              <ChevronRight aria-hidden className="-ml-1.5 size-[18px] shrink-0 text-[var(--doc-muted)]" />
            </Link>
          </li>
        ))}
      </ul>
      {patients.length > GROUP_SHOWN ? (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="min-h-[44px] w-full cursor-pointer border-t border-[var(--doc-border)] text-[13px] font-semibold text-[var(--doc-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
        >
          {all ? 'Show fewer' : `Show all ${patients.length}`}
        </button>
      ) : null}
    </section>
  );
}

/** Days since something should have happened. An emptied plan counts from the day it was emptied. */
function daysOf(patient: CaseloadPatient, reason: ReviewReason, now: Date): number {
  if (reason !== 'no_games') return daysWithoutPractice(patient, now);
  const since = patient.planChangedAt ?? patient.trialStartedAt ?? patient.createdAt;
  return Math.max(0, Math.floor((now.getTime() - Date.parse(since)) / DAY_MS));
}

/** Higher comes first in its group. */
function weight(patient: CaseloadPatient, reason: ReviewReason, now: Date): number {
  if (reason === 'accuracy') return patient.accuracyDrop!.before - patient.accuracyDrop!.now;
  if (reason === 'slowing') return patient.sessionsPrevious7Days - patient.sessionsLast7Days;
  return daysOf(patient, reason, now);
}

function Fact({ patient, reason, now }: { patient: CaseloadPatient; reason: ReviewReason; now: Date }) {
  const box = 'shrink-0 whitespace-nowrap text-right text-[13px] tabular-nums text-[var(--doc-muted)]';
  const strong = 'font-semibold text-[var(--doc-text)]';
  if (reason === 'accuracy' || reason === 'slowing') {
    const accuracy = reason === 'accuracy';
    const before = accuracy ? `${patient.accuracyDrop!.before}%` : patient.sessionsPrevious7Days;
    const after = accuracy ? `${patient.accuracyDrop!.now}%` : patient.sessionsLast7Days;
    const unit = accuracy ? '' : after === 1 ? ' session' : ' sessions';
    return (
      <span className={box}>
        <span aria-hidden>
          {before} → <span className={strong}>{after}</span>
          {unit}
        </span>
        <span className="sr-only">{accuracy ? `${after}, was ${before}` : `${after}${unit} this week, ${before} the week before`}</span>
      </span>
    );
  }
  const days = daysOf(patient, reason, now);
  if (days === 0) return <span className={box}>Since today</span>;
  return (
    <span className={box}>
      <span className={strong}>{days}</span> {days === 1 ? 'day' : 'days'}
    </span>
  );
}

function Nobody({ joined }: { joined: boolean }) {
  return (
    <section className={`${styles.card} px-4 py-8 text-center`}>
      {joined ? (
        <span
          aria-hidden
          className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-[var(--doc-success-bg)] text-[var(--doc-success-text)]"
        >
          <Check className="size-6" />
        </span>
      ) : null}
      <p className="text-[16px] font-semibold">{joined ? 'Everyone is on track' : 'No Sparks have joined yet'}</p>
      <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">
        {joined ? 'Nobody needs a review right now.' : 'Those who need a closer look will appear here.'}
      </p>
    </section>
  );
}
