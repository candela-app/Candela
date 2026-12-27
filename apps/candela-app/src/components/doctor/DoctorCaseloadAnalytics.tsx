'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  resolveStrictLocalPeriod,
  resolvedTimeZone,
  sortByName,
  type CaseloadPatient,
  type DoctorCaseloadAnalytics as DoctorCaseloadAnalyticsData,
  type PatientSummary,
  type StrictLocalPeriod,
} from '@candela/shared';
import { ApiError, getDoctorCaseloadAnalytics } from '@/lib/api';
import { ArrowRightIcon, SearchIcon, XIcon } from '@/components/icons/VectorIcons';
import { AlphabetList, letterRow } from '@/components/common/AlphabetList';
import { FloatingLabelInput } from '@/components/ui/FloatingLabelInput';
import { BarChart, NAVY, NEUTRAL, RingChart, STEPS } from '@/components/super-admin/Charts';
import { Caseload, patientPath } from './CaseloadUi';
import styles from './DoctorDashboard.module.css';
import { DoctorPeriodControls, type AnalyticsRangeChoice } from './DoctorPeriodControls';

interface DoctorCaseloadAnalyticsProps {
  patients: PatientSummary[];
  patientsLoading: boolean;
  patientsError: string;
  onRetryPatients: () => void;
}

function patientInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatLastSession(iso: string | null, timeZone: string): string {
  if (!iso) return 'No completed sessions saved yet';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Date unavailable';
  return `Last session: ${parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone,
  })}`;
}

const DAY_MS = 86_400_000;
const CHARTED = 8;

/** Facts about now, so the chosen period does not change them. */
export function PracticeNow({ patients }: { patients: CaseloadPatient[] }) {
  if (patients.length === 0) return null;
  const daysSince = ({ lastPracticeAt }: CaseloadPatient) =>
    lastPracticeAt ? (Date.now() - Date.parse(lastPracticeAt)) / DAY_MS : null;
  const inRange = (from: number, to: number) =>
    patients.filter((patient) => {
      const days = daysSince(patient);
      return days !== null && days >= from && days < to;
    }).length;
  const planned = patients
    .filter((patient) => patient.prescribedGameIds.length > 0)
    .sort((a, b) => b.planGamesPlayedLast7Days - a.planGamesPlayedLast7Days || a.name.localeCompare(b.name));
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className={`${styles.card} min-w-0 p-4 sm:p-6`}>
        <h2 className="text-[16px] font-semibold">When Sparks last practised</h2>
        <RingChart
          unit={patients.length === 1 ? 'Spark' : 'Sparks'}
          parts={[
            { label: 'In the last 7 days', value: inRange(-Infinity, 7), color: STEPS[0] },
            { label: '7 to 30 days ago', value: inRange(7, 30), color: STEPS[1] },
            { label: 'Over 30 days ago', value: inRange(30, Infinity), color: STEPS[2] },
            { label: 'Never', value: patients.filter((patient) => !patient.lastPracticeAt).length, color: NEUTRAL },
          ]}
        />
      </section>
      <section className={`${styles.card} min-w-0 p-4 sm:p-6`}>
        <h2 className="text-[16px] font-semibold">Plan games played this week</h2>
        <p className="mt-0.5 text-[13px] text-[var(--doc-muted)]">
          The games in each plan, and how many were finished in the last 7 days
          {planned.length > CHARTED ? `. First ${CHARTED} of ${planned.length} Sparks.` : '.'}
        </p>
        <BarChart
          series={[
            { label: 'Played', color: NAVY },
            { label: 'Not yet', color: NEUTRAL },
          ]}
          rows={planned.slice(0, CHARTED).map((patient) => ({
            id: patient.id,
            label: patient.name,
            values: [patient.planGamesPlayedLast7Days, patient.prescribedGameIds.length - patient.planGamesPlayedLast7Days],
            href: patientPath(patient.id, 'sessions'),
          }))}
          empty="No Spark has a plan yet."
        />
      </section>
    </div>
  );
}

export function DoctorCaseloadAnalytics({
  patients,
  patientsLoading,
  patientsError,
  onRetryPatients,
}: DoctorCaseloadAnalyticsProps) {
  const timeZone = useMemo(() => resolvedTimeZone(), []);
  const [choice, setChoice] = useState<AnalyticsRangeChoice>('30d');
  const [period, setPeriod] = useState<StrictLocalPeriod>(() =>
    resolveStrictLocalPeriod({ timeZone }),
  );

  const [caseload, setCaseload] = useState<DoctorCaseloadAnalyticsData | null>(null);
  const [caseloadLoading, setCaseloadLoading] = useState(true);
  const [caseloadError, setCaseloadError] = useState('');
  const requestSeq = useRef(0);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeRxOnly, setActiveRxOnly] = useState(false);

  const loadCaseload = useCallback(async (target: StrictLocalPeriod) => {
    const seq = ++requestSeq.current;
    setCaseloadLoading(true);
    setCaseloadError('');
    try {
      const result = await getDoctorCaseloadAnalytics({
        from: target.from,
        to: target.to,
        timeZone: target.timeZone,
      });
      if (seq === requestSeq.current) {
        setCaseload(result);
      }
    } catch (err) {
      if (seq === requestSeq.current) {
        setCaseload(null);
        setCaseloadError(
          err instanceof ApiError ? err.message : 'Failed to load caseload analytics.',
        );
      }
    } finally {
      if (seq === requestSeq.current) {
        setCaseloadLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadCaseload(period);
  }, [period, loadCaseload]);

  const filteredDirectory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortByName(patients).filter((patient) => {
      if (activeRxOnly && patient.prescribedModuleIds.length === 0) {
        return false;
      }
      if (!q) return true;
      return (
        patient.name.toLowerCase().includes(q) ||
        patient.email.toLowerCase().includes(q) ||
        patient.phone.toLowerCase().includes(q) ||
        patient.id.toLowerCase().includes(q)
      );
    });
  }, [patients, searchQuery, activeRxOnly]);

  const snapshotCards = [
    {
      label: 'My Sparks',
      value: caseload?.authorizedPatientCount ?? 0,
      note: 'Linked to you now.',
    },
    {
      label: 'Practised',
      value: caseload?.patientsWithCompletedSessionsCount ?? 0,
      note: 'Sparks with at least 1 finished game in this period.',
    },
    {
      label: 'Did not practise',
      value: caseload?.patientsWithNoCompletedSessionsCount ?? 0,
      note: 'Sparks without a finished game in this period.',
    },
    {
      label: 'Sessions',
      value: caseload?.totalCompletedSessionsCount ?? 0,
      note: 'Finished games of all your Sparks in this period.',
    },
  ];

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-[21px] font-semibold text-[var(--doc-text)]">Analytics</h1>
      </div>

      <section aria-label="Practice of your Sparks" className="space-y-3">
          <DoctorPeriodControls
            choice={choice}
            period={period}
            onChange={(nextChoice, nextPeriod) => {
              setChoice(nextChoice);
              setPeriod(nextPeriod);
            }}
          />
        {caseloadLoading ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 animate-pulse">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={`${styles.card} p-4`}>
                <div className="h-3.5 w-28 rounded bg-slate-200/80" />
                <div className="mt-3 h-7 w-12 rounded bg-slate-200/80" />
                <div className="mt-2 h-3 w-full rounded bg-shell-hover" />
              </div>
            ))}
          </div>
        ) : caseloadError ? (
          <div className={`${styles.card} border-[var(--doc-error-border)] bg-[var(--doc-error-bg)] p-4`}>
            <p className="text-[13px] font-medium text-[var(--doc-error-text)]">{caseloadError}</p>
            <button
              type="button"
              onClick={() => void loadCaseload(period)}
              className={`${styles.secondaryBtn} mt-3`}
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {snapshotCards.map((card) => (
              <div key={card.label} className={`${styles.card} p-4 max-sm:p-3.5`}>
                <p className="text-[12px] font-semibold text-[var(--doc-muted)]">{card.label}</p>
                <p className="mt-2 text-[26px] font-bold leading-none tabular-nums text-[var(--doc-text)]">
                  {card.value}
                </p>
                <p className="mt-2 text-[12px] leading-snug text-[var(--doc-muted)]">{card.note}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <Caseload>{({ patients: caseloadPatients }) => <PracticeNow patients={caseloadPatients} />}</Caseload>

      {/* Section B — Full patient directory */}
      <section aria-labelledby="patient-directory-heading" className={`${styles.card} p-4 sm:p-6`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
            <div className="min-w-0 flex-1">
              <h2
                id="patient-directory-heading"
                className="text-[18px] font-semibold text-[var(--doc-text)]"
              >
                All Sparks
              </h2>
            </div>
          )}

          <div className="flex w-full items-center gap-2 sm:w-auto">
            {!patientsLoading && !patientsError && patients.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => setActiveRxOnly((value) => !value)}
                  aria-pressed={activeRxOnly}
                  className={`min-h-10 flex-1 cursor-pointer rounded-[10px] border px-3 py-2 text-[12px] font-semibold transition-[background-color,border-color,color,box-shadow] duration-200 sm:min-h-0 sm:flex-none sm:py-1.5 ${
                    activeRxOnly
                      ? 'border-[var(--doc-accent)] bg-[var(--doc-accent)] text-[var(--doc-on-accent)] shadow-sm'
                      : 'border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] text-[var(--doc-muted)] hover:text-[var(--doc-text)]'
                  }`}
                >
                  Active prescription
                </button>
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
                  className={`flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border transition sm:size-[34px] ${
                    searchOpen
                      ? 'border-[var(--doc-accent)] bg-[var(--doc-accent)] text-[var(--doc-on-accent)]'
                      : 'border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] text-[var(--doc-muted)]'
                  }`}
                  title={searchOpen ? 'Close search' : 'Search Sparks'}
                  aria-label={searchOpen ? 'Close search' : 'Search Sparks'}
                >
                  {searchOpen ? <XIcon className="size-4" /> : <SearchIcon className="size-4" />}
                </button>
              </>
            ) : null}
          </div>
        </div>

        {patientsLoading ? (
          <div className="mt-4 space-y-2 animate-pulse">
            <div className="h-[58px] rounded-xl bg-shell-hover" />
            <div className="h-[58px] rounded-xl bg-shell-hover" />
          </div>
        ) : patientsError ? (
          <div className="mt-4 rounded-xl border border-[var(--doc-error-border)] bg-[var(--doc-error-bg)] p-4">
            <p className="text-[13px] font-medium text-[var(--doc-error-text)]">{patientsError}</p>
            <button
              type="button"
              onClick={onRetryPatients}
              className={`${styles.secondaryBtn} mt-3`}
            >
              Retry
            </button>
          </div>
        ) : patients.length === 0 ? (
          <p className="mt-4 text-[13px] text-[var(--doc-muted)]">No Sparks yet.</p>
        ) : filteredDirectory.length === 0 ? (
          <div className="py-8 text-center">
            <SearchIcon className="mx-auto mb-2 size-8 text-gray-300" />
            <p className="text-[13px] font-semibold text-[var(--doc-text)]">No matching Sparks</p>
            <p className="mt-1 text-[12px] text-[var(--doc-muted)]">
              Change the search or the filter.
            </p>
          </div>
        ) : (
          <div className="mt-4">
          <AlphabetList names={filteredDirectory.map((patient) => patient.name)}>
          <ul className="max-sm:divide-y max-sm:divide-[var(--doc-border)] sm:space-y-2">
            {filteredDirectory.map((patient) => (
              <li key={patient.id} {...letterRow(patient.name)} className="rounded-xl">
                <Link
                  href={`/doctor/patients/${patient.id}?view=analytics`}
                  className="group flex items-center justify-between gap-3 rounded-xl border border-[var(--doc-border)] bg-[var(--doc-surface-subtle)] px-3.5 py-3 text-[13px] transition max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:px-0 hover:border-[var(--doc-primary-border)] hover:bg-[var(--doc-primary-soft)]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden
                      className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-[var(--doc-accent)] text-[12px] font-bold uppercase text-[var(--doc-on-accent)]"
                    >
                      {patientInitials(patient.name)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--doc-text)]">{patient.name}</p>
                      <p className="truncate text-[12px] text-[var(--doc-muted)]">
                        {patient.prescribedModuleIds.length > 0
                          ? `${patient.prescribedModuleIds.length} active prescribed ${
                              patient.prescribedModuleIds.length === 1 ? 'module' : 'modules'
                            }`
                          : 'No active prescriptions'}
                      </p>
                    </div>
                  </div>
                  <span className="flex shrink-0 items-center gap-1.5 font-semibold text-[var(--doc-muted)] transition group-hover:text-[var(--doc-primary)]">
                    <span className="max-sm:sr-only">Analytics</span>
                    <ArrowRightIcon className="size-[14px]" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          </AlphabetList>
          </div>
        )}
      </section>
    </div>
  );
}
