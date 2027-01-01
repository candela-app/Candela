'use client';

import {
  CARE_REASONS,
  FOLLOW_UP_OUTCOMES,
  careReason,
  daysWithoutPractice,
  isCallBackDue,
  localDayKey,
  sortByName,
  sortForFollowUp,
  trialState,
  type CareReason,
  type CreateFollowUpRequest,
  type FollowUpOutcome,
  type PatientFollowUp,
  type PlatformPatient,
  type TableColumn,
} from '@candela/shared';
import { Phone, SlidersHorizontal, X } from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import { AdminDialog } from '@/components/admin/AdminDialog';
import { formatDate } from '@/components/admin/admin-types';
import { Badge, EmptyCard, FIELD, FilterTabs, TABLE_HEAD } from '@/components/admin/AdminUi';
import { AlphabetList, letterRow } from '@/components/common/AlphabetList';
import { ColumnHead, FilterNote, NoRows, useTable } from '@/components/common/TableFilter';
import { SearchInput } from '@/components/common/SearchInput';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { OpenList } from './OpenList';
import { Facts, Row, Rows } from './SuperAdminUi';
import { api, withEmergencyReason } from '@/lib/api';
import { useStaffAccess } from '@/lib/use-staff-access';
import { useToast } from '@/lib/toast-context';

const REASONS = ['Follow-up calls', 'Support request', 'Checking trials'];
/** Date only, so it stays on the same day in every time zone. */
const showDate = (iso: string) => formatDate(iso.length === 10 ? `${iso}T00:00:00` : iso);
const FIRST_SHOWN = 50;
const DIRECT = 'direct';

type View = 'all' | 'active' | 'ended' | 'call_back';
type Order = 'name' | 'call';
type Practice = 'any' | '7' | '14' | '30' | 'never';

const VIEWS: Array<{ id: View; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'On trial' },
  { id: 'ended', label: 'Trial ended' },
  { id: 'call_back', label: 'Call back due' },
];

const PRACTICES: Array<{ value: Practice; label: string }> = [
  { value: 'any', label: 'Any practice' },
  { value: '7', label: 'No practice for 7 days' },
  { value: '14', label: 'No practice for 14 days' },
  { value: '30', label: 'No practice for 30 days' },
  { value: 'never', label: 'Never started' },
];

function outcomeLabel(value: FollowUpOutcome): string {
  return FOLLOW_UP_OUTCOMES.find((outcome) => outcome.value === value)?.label ?? value;
}

function daysAgo(days: number): string {
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
}

function inView(patient: PlatformPatient, view: View, today: string): boolean {
  if (view === 'all') return true;
  if (view === 'call_back') return isCallBackDue(patient, today);
  return trialState(patient) === view;
}

function matchesPractice(patient: PlatformPatient, practice: Practice): boolean {
  if (practice === 'any') return true;
  if (practice === 'never') return !patient.lastPracticeAt;
  return daysWithoutPractice(patient) >= Number(practice);
}

function PracticeCell({ patient }: { patient: PlatformPatient }) {
  if (patient.lastPracticeAt) {
    const days = daysWithoutPractice(patient);
    return (
      <>
        <p className={`font-semibold ${days >= 7 ? 'text-[var(--doc-warning-text)]' : 'text-[var(--doc-text)]'}`}>{daysAgo(days)}</p>
        <p className="text-[var(--doc-muted)]">{patient.sessionCount === 1 ? '1 session' : `${patient.sessionCount} sessions`} in all</p>
      </>
    );
  }
  return (
    <>
      <p className="font-semibold text-[var(--doc-warning-text)]">Never started</p>
      <p className="text-[var(--doc-muted)]">
        {!patient.accountActivated
          ? 'Invitation not accepted'
          : patient.organizationId && patient.prescribedGames === 0
            ? 'No games prescribed yet'
            : `Joined ${showDate(patient.createdAt)}`}
      </p>
    </>
  );
}

function LastCallCell({ patient, today }: { patient: PlatformPatient; today: string }) {
  const last = patient.followUps[0];
  if (!last) return <p className="text-[var(--doc-muted)]">Not called</p>;
  const due = isCallBackDue(patient, today);
  return (
    <>
      <p className={`font-semibold ${due ? 'text-[var(--doc-primary)]' : 'text-[var(--doc-text)]'}`}>
        {last.outcome === 'call_back' && last.callBackOn
          ? `Call back ${due ? 'due' : 'on'} ${showDate(last.callBackOn)}`
          : outcomeLabel(last.outcome)}
      </p>
      <p className="text-[var(--doc-muted)]">
        Called {showDate(last.createdAt)}
        {last.callerName ? ` by ${last.callerName}` : ''}
      </p>
      {last.outcome === 'call_back' && last.callBackBy && last.callBackBy !== last.callerName ? (
        <p className="text-[var(--doc-muted)]">{last.callBackBy} will call</p>
      ) : null}
    </>
  );
}

/** When they last practised, in a few words. */
function practiceLine(patient: PlatformPatient): string {
  if (patient.lastPracticeAt) return `Last practice ${daysAgo(daysWithoutPractice(patient)).toLowerCase()}`;
  if (!patient.accountActivated) return 'Invitation not accepted';
  return patient.organizationId && patient.prescribedGames === 0 ? 'No games prescribed yet' : 'Never practised';
}

function trialLine(patient: PlatformPatient): string {
  const state = trialState(patient);
  if (state === 'not_started' || !patient.trialEndsAt) return 'Not started';
  return `${state === 'active' ? 'Ends' : 'Ended'} ${showDate(patient.trialEndsAt)}`;
}

const practisedAfterTrial = (patient: PlatformPatient) =>
  trialState(patient) === 'ended' &&
  patient.lastPracticeAt !== null &&
  patient.trialEndsAt !== null &&
  Date.parse(patient.lastPracticeAt) > Date.parse(patient.trialEndsAt);

/** Everything about one Spark that helps on a call, and the form to save it. */
function CallDialog({
  patient,
  today,
  canSave,
  onClose,
  onSaved,
}: {
  patient: PlatformPatient;
  today: string;
  canSave: boolean;
  onClose: () => void;
  onSaved: (call: PatientFollowUp) => void;
}) {
  const [outcome, setOutcome] = useState<FollowUpOutcome | ''>('');
  const [note, setNote] = useState('');
  const [callBackOn, setCallBackOn] = useState('');
  const { showContact } = useStaffAccess();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!outcome || saving) return;
    setSaving(true);
    setError('');
    const body: CreateFollowUpRequest = {
      outcome,
      note: note.trim() || undefined,
      callBackOn: outcome === 'call_back' ? callBackOn : undefined,
    };
    try {
      onSaved(
        await api<PatientFollowUp>(`/api/super-admin/patients/${patient.id}/follow-ups`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not save this call. Please try again.');
      setSaving(false);
    }
  }

  return (
    <AdminDialog
      title={patient.name}
      busy={saving}
      onClose={onClose}
      description={patient.call?.isGuardian ? `Ask for ${patient.call.name}, the parent or guardian.` : null}
    >
      {patient.call ? (
        <a href={`tel:${patient.call.phone}`} className={`${styles.primaryBtn} mb-2 min-h-[44px] w-full !text-[15px]`}>
          <Phone aria-hidden className="size-[18px]" />
          {patient.call.phone}
        </a>
      ) : null}
      <Facts
        items={[
          ['Phone', patient.call ? null : noPhone(patient, showContact)],
          ['Hospital', patient.organizationName ?? 'Direct Spark'],
          ['Last practice', patient.lastPracticeAt ? daysAgo(daysWithoutPractice(patient)) : practiceLine(patient)],
          ['Sessions', patient.sessionCount || null],
          ['Trial', trialLine(patient)],
          ['Since the trial ended', practisedAfterTrial(patient) ? 'Still practised' : null],
        ]}
      />
      {patient.followUps.length > 0 ? (
        <div className="border-t border-[var(--doc-border)] py-[13px]">
          <h3 className="text-[13px] font-semibold">Earlier calls</h3>
          <ul className="mt-[8px] space-y-[8px] text-[13px] leading-[21px]">
            {patient.followUps.map((call) => (
              <li key={call.id}>
                <span className="font-semibold">{outcomeLabel(call.outcome)}</span>{' '}
                <span className="text-[var(--doc-muted)]">
                  · {showDate(call.createdAt)}
                  {call.callerName ? ` · ${call.callerName}` : ''}
                </span>
                {call.note ? <p className="break-words text-[var(--doc-muted)]">{call.note}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {canSave && patient.call ? (
      <form onSubmit={save} className="mt-3 space-y-[13px] border-t border-[var(--doc-border)] pt-4">
        <label className="block text-[13px] font-semibold">
          What happened on the call?
          <select
            required
            value={outcome}
            onChange={(event) => setOutcome(event.target.value as FollowUpOutcome)}
            className={`${FIELD} mt-[5px] w-full`}
          >
            <option value="">Choose one</option>
            {FOLLOW_UP_OUTCOMES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {outcome === 'call_back' ? (
          <label className="block text-[13px] font-semibold">
            Call back on
            <input
              type="date"
              required
              min={today}
              value={callBackOn}
              onChange={(event) => setCallBackOn(event.target.value)}
              className={`${FIELD} mt-[5px] w-full`}
            />
          </label>
        ) : null}
        {outcome === 'do_not_call' ? (
          <p className="text-[13px] leading-[21px] text-[var(--doc-muted)]">
            The phone number will be hidden. This cannot be undone here.
          </p>
        ) : null}
        <label className="block text-[13px] font-semibold">
          Note (optional)
          <textarea
            value={note}
            maxLength={500}
            rows={3}
            onChange={(event) => setNote(event.target.value)}
            placeholder="What they said, or why they stopped. No medical details."
            className={`${FIELD} mt-[5px] w-full py-[8px] font-normal`}
          />
        </label>
        {error ? (
          <p role="alert" className="text-[13px] text-[var(--doc-error-text)]">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-[8px]">
          <button type="button" onClick={onClose} disabled={saving} className={styles.secondaryBtn}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={styles.primaryBtn}>
            {saving ? 'Saving…' : 'Save call'}
          </button>
        </div>
        <p className="text-[12px] text-[var(--doc-muted)]">Send medical questions to their doctor or hospital.</p>
      </form>
      ) : (
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={onClose} className={styles.secondaryBtn}>
            Close
          </button>
        </div>
      )}
    </AdminDialog>
  );
}

/** How long ago, in the same steps as the practice filter. */
function practiceStep(patient: PlatformPatient): string {
  if (!patient.lastPracticeAt) return 'Never started';
  const days = daysWithoutPractice(patient);
  if (days < 7) return 'In the last 7 days';
  return days < 14 ? '7 to 13 days ago' : days < 30 ? '14 to 29 days ago' : '30 days ago or more';
}

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) : null);
const TRIAL_LABELS = { not_started: 'Not started', active: 'On trial', ended: 'Ended' };

/** Why there is no number to call. */
function noPhone(row: PlatformPatient, showContact: boolean): string {
  if (row.callsOff) return 'Asked not to be called';
  return showContact ? 'No phone number' : 'Hidden for your role';
}

function callColumns(today: string, showContact: boolean): TableColumn<PlatformPatient>[] {
  return [
    { key: 'name', label: 'Spark', value: (row) => row.name },
    { key: 'hospital', label: 'Hospital', value: (row) => row.organizationName ?? 'Direct Spark' },
    { key: 'practice', label: 'Last practice', kind: 'date', value: practiceStep, sort: (row) => time(row.lastPracticeAt) },
    { key: 'trial', label: 'Trial', kind: 'date', value: (row) => TRIAL_LABELS[trialState(row)], sort: (row) => time(row.trialEndsAt) },
    {
      key: 'call',
      label: 'Last call',
      kind: 'date',
      value: (row) =>
        isCallBackDue(row, today) ? 'Call back due' : row.followUps[0] ? outcomeLabel(row.followUps[0].outcome) : 'Not called',
      sort: (row) => time(row.followUps[0]?.createdAt),
    },
    {
      key: 'phone',
      label: 'Phone',
      value: (row) => (row.call ? 'Can be called' : noPhone(row, showContact)),
    },
  ];
}

/** One line on a phone. The button calls, and the rest opens with a tap. */
function CallRow({ patient, due, onOpen }: { patient: PlatformPatient; due: boolean; onOpen: () => void }) {
  return (
    <>
      <div className="min-w-0 flex-1">
        <Row
          title={patient.name}
          line={practiceLine(patient)}
          end={due ? <Badge tone="warning">Call back</Badge> : null}
          onOpen={onOpen}
        />
      </div>
      {patient.call ? (
        <a
          href={`tel:${patient.call.phone}`}
          aria-label={`Call ${patient.call.isGuardian ? `${patient.call.name} about ` : ''}${patient.name}`}
          className="mr-3 flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--doc-primary-soft)] text-[var(--doc-primary)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
        >
          <Phone aria-hidden className="size-[18px]" />
        </a>
      ) : null}
    </>
  );
}

function CallTable({
  rows,
  order,
  today,
  onCall,
}: {
  rows: PlatformPatient[];
  order: Order;
  today: string;
  onCall: (id: string) => void;
}) {
  const { can, showContact } = useStaffAccess();
  const canSave = can('patients', 'manage');
  const [showAll, setShowAll] = useState(false);
  const table = useTable(rows, callColumns(today, showContact), order);
  const byName = table.sort ? table.sort.key === 'name' : order === 'name';
  // Every letter must lead to its names, so that order is never cut short.
  const shown = showAll || byName ? table.rows : table.rows.slice(0, FIRST_SHOWN);

  return (
    <>
      <FilterNote table={table} />
      <div className="sm:hidden">
        <AlphabetList names={shown.map(({ name }) => name)} enabled={byName}>
          <Rows label="Sparks">
            {shown.map((row) => (
              <li key={row.id} {...letterRow(row.name)} className="flex items-center">
                <CallRow patient={row} due={isCallBackDue(row, today)} onOpen={() => onCall(row.id)} />
              </li>
            ))}
          </Rows>
        </AlphabetList>
      </div>
      <div className="max-sm:hidden">
      <AlphabetList names={shown.map(({ name }) => name)} enabled={byName}>
      <div className={`${styles.card} overflow-x-auto`}>
        <table className="w-full min-w-[820px] text-left text-[13px] leading-[21px]">
          <thead className={TABLE_HEAD}>
            <tr>
              {table.columns.map(({ key }) => (
                <ColumnHead key={key} table={table} column={key} className="px-[13px] py-[10px] font-semibold first:pl-[21px]" />
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--doc-border)]">
            <NoRows table={table} />
            {shown.map((row) => (
              <tr key={row.id} {...letterRow(row.name)} className="align-top transition-colors hover:bg-[var(--doc-surface-subtle)]">
                <td className="py-[13px] pl-[21px] pr-[13px]">
                  <p className="font-semibold text-[var(--doc-text)]">{row.name}</p>
                </td>
                <td className="px-[13px] py-[13px]">
                  <p>{row.organizationName ?? 'Direct Spark'}</p>
                </td>
                <td className="px-[13px] py-[13px]">
                  <PracticeCell patient={row} />
                </td>
                <td className="whitespace-nowrap px-[13px] py-[13px]">
                  {trialLine(row)}
                </td>
                <td className="px-[13px] py-[13px]">
                  <LastCallCell patient={row} today={today} />
                </td>
                <td className="px-[13px] py-[13px]">
                  {row.call ? (
                    <>
                      <a href={`tel:${row.call.phone}`} className="whitespace-nowrap font-semibold text-[var(--doc-text)] hover:underline">
                        {row.call.phone}
                      </a>
                      {row.call.isGuardian ? <p className="text-[var(--doc-muted)]">{row.call.name} (guardian)</p> : null}
                      {canSave ? (
                        <button
                          type="button"
                          aria-label={`Save a call about ${row.name}`}
                          onClick={() => onCall(row.id)}
                          className="block cursor-pointer font-semibold text-[var(--doc-primary)] hover:underline"
                        >
                          Save a call
                        </button>
                      ) : null}
                    </>
                  ) : (
                    <p className="text-[var(--doc-muted)]">{noPhone(row, showContact)}</p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </AlphabetList>
      </div>
      {shown.length < table.rows.length ? (
        <button type="button" onClick={() => setShowAll(true)} className={styles.secondaryBtn}>
          Show {table.rows.length - shown.length} more
        </button>
      ) : null}
    </>
  );
}

/** Every patient with their hospital, trial and last practice, for follow-up calls. The doctor is not shown. */
export function PatientsPanel({ initialCare }: { initialCare: string | null }) {
  const toast = useToast();
  const [patients, setPatients] = useState<PlatformPatient[] | null>(null);
  const [view, setView] = useState<View>('all');
  const [care, setCare] = useState<CareReason | ''>(
    () => CARE_REASONS.find((reason) => reason.value === initialCare)?.value ?? '',
  );
  const [practice, setPractice] = useState<Practice>(care ? 'any' : '7');
  const [hospital, setHospital] = useState('');
  const [search, setSearch] = useState('');
  const [order, setOrder] = useState<Order>('name');
  const [callingId, setCallingId] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { can, showContact } = useStaffAccess();
  const today = localDayKey(new Date());

  const hospitals = useMemo(() => {
    const names = new Map<string, string>();
    patients?.forEach((row) => {
      if (row.organizationId) names.set(row.organizationId, row.organizationName ?? 'Hospital');
    });
    return Array.from(names).sort((a, b) => a[1].localeCompare(b[1]));
  }, [patients]);

  if (!patients) {
    return (
      <OpenList
        title="Why do you need the Spark list?"
        description="It shows names and phone numbers, so each opening is recorded with your reason."
        reasons={REASONS}
        action="Show Sparks"
        onSubmit={async (reason) =>
          setPatients(await api<PlatformPatient[]>('/api/super-admin/patients', withEmergencyReason(reason)))
        }
      />
    );
  }

  const query = search.trim().toLowerCase();
  const matching = patients.filter(
    (row) =>
      matchesPractice(row, practice) &&
      (!care || careReason(row) === care) &&
      (!hospital || (hospital === DIRECT ? !row.organizationId : row.organizationId === hospital)) &&
      (!query ||
        [row.name, row.email, row.organizationName].some((text) => text?.toLowerCase().includes(query))),
  );
  // A promised call must not disappear because the patient has practised since.
  const due = patients.filter((row) => isCallBackDue(row, today));
  const rowsIn = (id: View) => (id === 'call_back' ? due : matching.filter((row) => inView(row, id, today)));
  const rows = order === 'name' ? sortByName(rowsIn(view)) : sortForFollowUp(rowsIn(view), today);
  const calling = patients.find((row) => row.id === callingId);
  const chosen = [
    care ? { label: CARE_REASONS.find(({ value }) => value === care)!.label, clear: () => setCare('') } : null,
    practice === 'any'
      ? null
      : { label: PRACTICES.find(({ value }) => value === practice)!.label, clear: () => setPractice('any') },
    hospital
      ? {
          label: hospital === DIRECT ? 'Direct Sparks only' : (hospitals.find(([id]) => id === hospital)?.[1] ?? 'Hospital'),
          clear: () => setHospital(''),
        }
      : null,
  ].filter((item) => item !== null);

  return (
    <section className="space-y-[16px]">
      <div className="flex items-center gap-[8px]">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Name or hospital"
          aria-label="Search Sparks"
          className="min-w-0 flex-1 sm:max-w-80"
        />
        <button
          type="button"
          aria-expanded={filtersOpen}
          aria-controls="call-filters"
          onClick={() => setFiltersOpen(!filtersOpen)}
          className={`${styles.secondaryBtn} min-h-[40px] shrink-0`}
        >
          <SlidersHorizontal aria-hidden className="size-4" />
          Filters
        </button>
      </div>
      {filtersOpen ? (
        <div id="call-filters" className={`${styles.card} grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4`}>
        <select
          aria-label="Needs attention"
          value={care}
          onChange={(event) => {
            setCare(event.target.value as CareReason | '');
            // Each reason has its own rule about practice.
            if (event.target.value) setPractice('any');
          }}
          className={`${FIELD} w-full`}
        >
          <option value="">Any reason to call</option>
          {CARE_REASONS.map((reason) => (
            <option key={reason.value} value={reason.value}>
              {reason.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Practice"
          value={practice}
          onChange={(event) => setPractice(event.target.value as Practice)}
          className={`${FIELD} w-full`}
        >
          {PRACTICES.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="Hospital"
          value={hospital}
          onChange={(event) => setHospital(event.target.value)}
          className={`${FIELD} w-full`}
        >
          <option value="">All hospitals and direct Sparks</option>
          <option value={DIRECT}>Direct Sparks only</option>
          {hospitals.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select aria-label="Order" value={order} onChange={(event) => setOrder(event.target.value as Order)} className={`${FIELD} w-full`}>
          <option value="name">Name, A to Z</option>
          <option value="call">Who to call first</option>
        </select>
        </div>
      ) : null}
      {chosen.length > 0 ? (
        <ul aria-label="Filters in use" className="flex flex-wrap gap-2">
          {chosen.map(({ label, clear }) => (
            <li key={label}>
              <button
                type="button"
                aria-label={`Remove filter: ${label}`}
                onClick={clear}
                className="flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--doc-primary-border)] bg-[var(--doc-primary-soft)] pl-3.5 pr-2.5 text-[13px] font-semibold text-[var(--doc-primary)] focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)]"
              >
                {label}
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <FilterTabs
        label="Filter Sparks"
        value={view}
        onChange={setView}
        options={VIEWS.map(({ id, label }) => ({ value: id, label, count: rowsIn(id).length }))}
      />

      {rows.length === 0 ? (
        <EmptyCard>No Sparks match these choices.</EmptyCard>
      ) : (
        <CallTable rows={rows} order={order} today={today} onCall={setCallingId} />
      )}

      {calling ? (
        <CallDialog
          patient={calling}
          today={today}
          canSave={can('patients', 'manage')}
          onClose={() => setCallingId(null)}
          onSaved={(call) => {
            setPatients((list) =>
              (list ?? []).map((row) =>
                row.id === calling.id
                  ? {
                      ...row,
                      followUps: [call, ...row.followUps],
                      ...(call.outcome === 'do_not_call' ? { call: null, callsOff: true } : {}),
                    }
                  : row,
              ),
            );
            setCallingId(null);
            toast.success('Call saved');
          }}
        />
      ) : null}
    </section>
  );
}
