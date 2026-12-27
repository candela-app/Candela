'use client';

import {
  GUARDIAN_RELATIONSHIP_OPTIONS,
  PHONE_ERROR_MESSAGE,
  birthDateProblem,
  isE164Phone,
  normalizePhoneInput,
  type ConsentGivenBy,
  type ConsentStatus,
  type GiveConsentRequest,
} from '@candela/shared';
import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { AuthShell, Field, PrimaryButton } from '@/components/auth/AuthForm';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { WEBSITE_URL } from '@/lib/website-url';

const LINK = 'font-semibold text-brand underline underline-offset-2';

function PolicyLinks() {
  return (
    <>
      <a className={LINK} href={`${WEBSITE_URL}/terms`} target="_blank" rel="noreferrer">
        Terms of Use
      </a>{' '}
      and{' '}
      <a className={LINK} href={`${WEBSITE_URL}/privacy`} target="_blank" rel="noreferrer">
        Privacy Policy
      </a>
    </>
  );
}

function Choice({
  type,
  checked,
  onChange,
  children,
}: {
  type: 'checkbox' | 'radio';
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-2 text-sm leading-6 text-shell-text">
      <input
        type={type}
        name={type === 'radio' ? 'consent-given-by' : undefined}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 size-4 shrink-0 accent-brand"
      />
      <span>{children}</span>
    </label>
  );
}

/**
 * Asks each signed-in person once per wording version, however their account was created.
 * A patient first gives a missing date of birth, which decides who may agree, and then a missing phone number.
 */
export function ConsentGate({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [pending, setPending] = useState<{ userId: string; status: ConsentStatus } | null>(null);
  const [changingBirthDate, setChangingBirthDate] = useState(false);
  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    // A failed check lets the person continue; they are asked on their next visit.
    api<ConsentStatus>('/api/me/consent').then(
      (status) => {
        if (!cancelled) setPending({ userId, status });
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!session || !userId || pending?.userId !== userId) return <>{children}</>;
  const { status } = pending;
  const update = (next: ConsentStatus) => setPending({ userId, status: next });
  if (status.birthDateRequired || changingBirthDate) {
    return (
      <BirthDateForm
        onDone={(next) => {
          setChangingBirthDate(false);
          update(next);
        }}
      />
    );
  }
  if (status.required) {
    return (
      <ConsentForm
        isPatient={session.user.role === 'patient'}
        version={status.version}
        guardianRequired={status.guardianRequired}
        onChangeBirthDate={() => setChangingBirthDate(true)}
        onDone={update}
      />
    );
  }
  if (status.phoneRequired) return <PhoneForm onDone={() => setPending(null)} />;
  return <>{children}</>;
}

function BirthDateForm({ onDone }: { onDone: (status: ConsentStatus) => void }) {
  const { logout } = useAuth();
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const problem = birthDateProblem(value);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api('/api/me/profile', { method: 'PATCH', body: JSON.stringify({ dateOfBirth: value }) });
      onDone(await api<ConsentStatus>('/api/me/consent'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not save the date of birth. Please try again.');
      setSaving(false);
    }
  };

  return (
    <AuthShell title="Patient’s date of birth" subtitle="We need this for every patient. For a child, enter the child’s date of birth, not yours.">
      <form onSubmit={submit} noValidate>
        <label className="mb-4 block text-sm font-semibold text-shell-text">
          Date of birth
          <input
            type="date"
            value={value}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(event) => setValue(event.target.value)}
            autoComplete="bday"
            required
            className="mt-2 min-h-[52px] w-full rounded-xl border border-shell-border bg-white px-3 text-sm font-normal outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </label>
        {error ? (
          <p role="alert" className="mb-3 text-sm font-medium text-red-700">
            {error}
          </p>
        ) : null}
        <PrimaryButton disabled={!value || saving}>{saving ? 'Saving…' : 'Save and continue'}</PrimaryButton>
      </form>
      <button
        type="button"
        onClick={() => void logout()}
        className="mt-3 w-full py-2 text-sm font-semibold text-shell-muted hover:text-shell-text"
      >
        Sign out
      </button>
    </AuthShell>
  );
}

function PhoneForm({ onDone }: { onDone: () => void }) {
  const { logout } = useAuth();
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const phone = normalizePhoneInput(value);
    if (!isE164Phone(phone)) {
      setError(PHONE_ERROR_MESSAGE);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api('/api/me/profile', { method: 'PATCH', body: JSON.stringify({ phone }) });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not save your number. Please try again.');
      setSaving(false);
    }
  };

  return (
    <AuthShell title="Add your phone number" subtitle="We need a number for every account. For a child, enter the parent’s or guardian’s number.">
      <form onSubmit={submit} noValidate>
        <Field label="Phone" type="tel" value={value} onChange={setValue} autoComplete="tel" />
        <p className="mb-4 text-xs leading-5 text-shell-muted">
          Kandela may call you about your account and the service, such as maintenance. To stop calls, tell us when we call or
          write to us.
        </p>
        {error ? (
          <p role="alert" className="mb-3 text-sm font-medium text-red-700">
            {error}
          </p>
        ) : null}
        <PrimaryButton disabled={!value.trim() || saving}>{saving ? 'Saving…' : 'Save and continue'}</PrimaryButton>
      </form>
      <button
        type="button"
        onClick={() => void logout()}
        className="mt-3 w-full py-2 text-sm font-semibold text-shell-muted hover:text-shell-text"
      >
        Sign out
      </button>
    </AuthShell>
  );
}

function ConsentForm({
  isPatient,
  version,
  guardianRequired,
  onChangeBirthDate,
  onDone,
}: {
  isPatient: boolean;
  version: string;
  guardianRequired: boolean;
  onChangeBirthDate: () => void;
  onDone: (status: ConsentStatus) => void;
}) {
  const { logout } = useAuth();
  const [givenBy, setGivenBy] = useState<ConsentGivenBy | null>(isPatient ? (guardianRequired ? 'guardian' : null) : 'staff');
  const [guardianName, setGuardianName] = useState('');
  const [guardianRelationship, setGuardianRelationship] = useState('');
  const [agreesTerms, setAgreesTerms] = useState(false);
  const [agreesHealth, setAgreesHealth] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const byGuardian = givenBy === 'guardian';
  const ready =
    givenBy !== null &&
    agreesTerms &&
    agreesHealth &&
    (!byGuardian || (guardianName.trim().length >= 2 && guardianRelationship !== ''));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || !givenBy || saving) return;
    setSaving(true);
    setError('');
    const body: GiveConsentRequest = {
      version,
      givenBy,
      ...(byGuardian ? { guardianName: guardianName.trim(), guardianRelationship } : {}),
    };
    try {
      onDone(await api<ConsentStatus>('/api/me/consent', { method: 'POST', body: JSON.stringify(body) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not save your answer. Please try again.');
      setSaving(false);
    }
  };

  return (
    <AuthShell title="Before you continue" subtitle="Please read this and tell us if you agree.">
      <form onSubmit={submit}>
        {guardianRequired ? (
          <p className="mb-4 text-sm leading-6 text-shell-text">
            The patient is under 18, so a parent or legal guardian must agree.{' '}
            <button type="button" onClick={onChangeBirthDate} className={LINK}>
              Change the date of birth
            </button>
          </p>
        ) : isPatient ? (
          <fieldset className="mb-4">
            <legend className="mb-1 text-sm font-bold text-shell-text">Who is agreeing?</legend>
            <Choice type="radio" checked={givenBy === 'self'} onChange={() => setGivenBy('self')}>
              I am the patient, and I am 18 or over
            </Choice>
            <Choice type="radio" checked={byGuardian} onChange={() => setGivenBy('guardian')}>
              I am the patient’s parent or legal guardian
            </Choice>
          </fieldset>
        ) : null}

        {byGuardian ? (
          <div className="mb-2">
            <Field label="Your full name" value={guardianName} onChange={setGuardianName} autoComplete="name" />
            <label className="mb-4 block text-sm font-semibold text-shell-text">
              Your relationship to the patient
              <select
                value={guardianRelationship}
                onChange={(event) => setGuardianRelationship(event.target.value)}
                className="mt-2 min-h-[52px] w-full rounded-xl border border-shell-border bg-white px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              >
                <option value="">Choose one</option>
                {GUARDIAN_RELATIONSHIP_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}

        <div className="mb-4 border-t border-shell-border pt-3">
          <Choice type="checkbox" checked={agreesTerms} onChange={setAgreesTerms}>
            I have read and agree to the <PolicyLinks />.
          </Choice>
          <Choice type="checkbox" checked={agreesHealth} onChange={setAgreesHealth}>
            {isPatient
              ? `I agree that Kandela can use ${byGuardian ? 'the patient’s' : 'my'} health information and practice results to run the activities and show progress to the care team.`
              : 'I will open only the patient records I need for my work, and I will make sure consent is given before a patient is added.'}
          </Choice>
        </div>

        {isPatient ? (
          <p className="mb-4 text-sm leading-6 text-shell-text">
            Kandela may call you about your account and the service, such as maintenance. To stop calls, tell us when we call or
            write to us.
          </p>
        ) : null}

        {isPatient ? (
          <p className="mb-4 text-xs leading-5 text-shell-muted">
            Kandela adds practice to your therapy. It does not replace it. You can change your mind later by writing to us
            from the{' '}
            <a className={LINK} href={`${WEBSITE_URL}/contact`} target="_blank" rel="noreferrer">
              contact page
            </a>
            .
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="mb-3 text-sm font-medium text-red-700">
            {error}
          </p>
        ) : null}
        <PrimaryButton disabled={!ready || saving}>{saving ? 'Saving…' : 'Agree and continue'}</PrimaryButton>
      </form>
      <button
        type="button"
        onClick={() => void logout()}
        className="mt-3 w-full py-2 text-sm font-semibold text-shell-muted hover:text-shell-text"
      >
        I do not agree, sign me out
      </button>
    </AuthShell>
  );
}
