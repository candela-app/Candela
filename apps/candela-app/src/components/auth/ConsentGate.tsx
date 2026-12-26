'use client';

import {
  GUARDIAN_RELATIONSHIP_OPTIONS,
  type ConsentGivenBy,
  type ConsentStatus,
  type GiveConsentRequest,
} from '@candela/shared';
import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { AuthShell, Field, PrimaryButton } from '@/components/auth/AuthForm';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { WEBSITE_URL } from '@/lib/website-url';

const LINK = 'font-semibold text-shell-blue underline underline-offset-2';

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
        className="mt-1 size-4 shrink-0 accent-blue-600"
      />
      <span>{children}</span>
    </label>
  );
}

/** Asks each signed-in person once per wording version, however their account was created. */
export function ConsentGate({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [pending, setPending] = useState<{ userId: string; version: string } | null>(null);
  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    // A failed check lets the person continue; they are asked on their next visit.
    api<ConsentStatus>('/api/me/consent').then(
      (status) => {
        if (!cancelled) setPending(status.required ? { userId, version: status.version } : null);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!session || pending?.userId !== userId) return <>{children}</>;
  return (
    <ConsentForm
      isPatient={session.user.role === 'patient'}
      version={pending.version}
      onDone={() => setPending(null)}
    />
  );
}

function ConsentForm({ isPatient, version, onDone }: { isPatient: boolean; version: string; onDone: () => void }) {
  const { logout } = useAuth();
  const [givenBy, setGivenBy] = useState<ConsentGivenBy | null>(isPatient ? null : 'staff');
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
      await api<ConsentStatus>('/api/me/consent', { method: 'POST', body: JSON.stringify(body) });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not save your answer. Please try again.');
      setSaving(false);
    }
  };

  return (
    <AuthShell title="Before you continue" subtitle="Please read this and tell us if you agree.">
      <form onSubmit={submit}>
        {isPatient ? (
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
                className="mt-2 min-h-[52px] w-full rounded-xl border border-shell-border bg-white px-3 text-sm outline-none focus:border-shell-blue focus:ring-2 focus:ring-shell-blue/20"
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
