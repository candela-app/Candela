'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import {
  REVIEW_REASONS,
  assignmentLevelName,
  daysWithoutPractice,
  resolvedTimeZone,
  reviewReason,
  sortByName,
  type CaseloadPatient,
  type DoctorCaseload,
  type ReviewReason,
} from '@candela/shared';
import { EmptyCard, FIELD } from '@/components/admin/AdminUi';
import { formatDate, initials } from '@/components/admin/admin-types';
import { AlphabetList, letterRow } from '@/components/common/AlphabetList';
import { Loaded } from '@/components/super-admin/Loaded';
import styles from './DoctorDashboard.module.css';
import { moduleName } from './DoctorPatientAssignments';

export type PatientView = 'analytics' | 'insights' | 'sessions' | 'prescription' | 'devices';
export const patientPath = (id: string, view?: PatientView) => `/doctor/patients/${id}${view ? `?view=${view}` : ''}`;

/** Analytics with the game, its level and the number of days already chosen. */
export function patientGamePath(id: string, gameId: string, levelId: string | null, days: number): string {
  const query = new URLSearchParams({ view: 'analytics', game: gameId, days: String(days) });
  if (levelId) query.set('level', levelId);
  return `/doctor/patients/${id}?${query}`;
}

export const shortDate = formatDate;

export const gameAndLevel = (gameId: string, levelId: string | null) =>
  levelId ? `${moduleName(gameId)}, ${assignmentLevelName(gameId, levelId)}` : moduleName(gameId);

export const caseloadPath = () => `/api/doctors/me/caseload?timeZone=${encodeURIComponent(resolvedTimeZone())}`;

/** The doctor's patients with their practice facts, read again each time a page opens. */
export function Caseload({ children }: { children: (data: DoctorCaseload, reload: () => Promise<void>) => ReactNode }) {
  const path = useMemo(caseloadPath, []);
  return <Loaded<DoctorCaseload> path={path}>{children}</Loaded>;
}

/** A round button with only an icon, as for the search on a phone. */
export const ICON_BUTTON =
  'flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--doc-border)] bg-white text-[var(--doc-text)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--doc-primary)]';

export function PatientName({ name, detail }: { name: string; detail?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--doc-primary-soft)] text-[12px] font-semibold text-[var(--doc-primary)]"
      >
        {initials(name)}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[14px] font-semibold">{name}</span>
        {detail ? <span className="block truncate text-[12px] text-[var(--doc-muted)]">{detail}</span> : null}
      </span>
    </span>
  );
}

/** The patients whose name or email has the words, by name. No words: everyone. */
export function searchPatients(patients: CaseloadPatient[], query: string): CaseloadPatient[] {
  const text = query.trim().toLowerCase();
  return sortByName(
    text
      ? patients.filter(({ name, email }) => name.toLowerCase().includes(text) || email.toLowerCase().includes(text))
      : patients,
  );
}

/** The patients by name, with letters to jump to. A search box appears once the list is long enough. Rows need `letterRow`. */
export function SearchedPatients({
  patients,
  empty,
  letters = true,
  children,
}: {
  patients: CaseloadPatient[];
  empty: string;
  /** False when the list shows its own letters. */
  letters?: boolean;
  children: (shown: CaseloadPatient[]) => ReactNode;
}) {
  const [query, setQuery] = useState('');
  const shown = searchPatients(patients, query);
  if (patients.length === 0) return <EmptyCard>{empty}</EmptyCard>;
  return (
    <>
      {patients.length > 5 ? (
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name or email"
          aria-label="Search Sparks"
          className={`${FIELD} w-full max-w-[320px]`}
        />
      ) : null}
      {shown.length === 0 ? (
        <EmptyCard>No Spark matches “{query.trim()}”.</EmptyCard>
      ) : (
        <AlphabetList names={shown.map(({ name }) => name)} enabled={letters}>
          {children(shown)}
        </AlphabetList>
      )}
    </>
  );
}

export interface ReviewItem {
  patient: CaseloadPatient;
  reason: ReviewReason;
}

/** Most urgent first. */
export function patientsToReview(patients: CaseloadPatient[]): ReviewItem[] {
  const now = new Date();
  const found = patients.flatMap((patient) => {
    const reason = reviewReason(patient, now);
    return reason ? [{ patient, reason }] : [];
  });
  return REVIEW_REASONS.flatMap(({ value }) => found.filter((item) => item.reason === value));
}

function reviewDetail({ patient, reason }: ReviewItem): string {
  if (reason === 'no_games') return `Added on ${shortDate(patient.createdAt)}`;
  if (reason === 'not_started') return `Added on ${shortDate(patient.createdAt)}`;
  if (reason === 'stopped') return `Last practice on ${shortDate(patient.lastPracticeAt!)}`;
  if (reason === 'slowing') return `${patient.sessionsLast7Days} sessions this week, ${patient.sessionsPrevious7Days} the week before`;
  const drop = patient.accuracyDrop!;
  return `${gameAndLevel(drop.gameId, drop.levelId)}: ${drop.now}%, was ${drop.before}%`;
}

/** The reason and its detail in one line, for a phone. */
function shortReview({ patient, reason }: ReviewItem): string {
  if (reason === 'no_games') return 'Waiting for games';
  if (reason === 'not_started') return `Never played, added on ${shortDate(patient.createdAt)}`;
  if (reason === 'stopped') return `Stopped, ${Math.floor(daysWithoutPractice(patient, new Date()))} days without practice`;
  if (reason === 'slowing') return `Slowing down: ${patient.sessionsLast7Days} this week, ${patient.sessionsPrevious7Days} before`;
  const drop = patient.accuracyDrop!;
  return `Accuracy is lower: ${drop.now}%, was ${drop.before}%`;
}

/** Where the doctor can do something about it. */
export const REVIEW_VIEW: Record<ReviewReason, PatientView> = {
  no_games: 'prescription',
  accuracy: 'analytics',
  slowing: 'sessions',
  stopped: 'sessions',
  not_started: 'prescription',
};

export function ReviewList({ items, short = false }: { items: ReviewItem[]; short?: boolean }) {
  return (
    <ul className="divide-y divide-[var(--doc-border)]">
      {items.map((item) => {
        if (short) {
          return (
            <li key={item.patient.id}>
              <Link
                href={patientPath(item.patient.id, REVIEW_VIEW[item.reason])}
                className={`${styles.rowLink} flex min-h-[58px] items-center justify-between gap-2`}
              >
                <PatientName name={item.patient.name} detail={shortReview(item)} />
                <ChevronRight aria-hidden className="size-[18px] shrink-0 text-[var(--doc-muted)]" />
              </Link>
            </li>
          );
        }
        const reason = REVIEW_REASONS.find(({ value }) => value === item.reason)!;
        return (
          <li key={item.patient.id} {...letterRow(item.patient.name)}>
            <Link
              href={patientPath(item.patient.id, REVIEW_VIEW[item.reason])}
              className={`${styles.rowLink} flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-2 py-3`}
            >
              <PatientName name={item.patient.name} detail={reviewDetail(item)} />
              <span
                title={reason.help}
                className="shrink-0 rounded-full border border-[var(--doc-warning-border)] bg-[var(--doc-warning-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--doc-warning-text)]"
              >
                {reason.label}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
