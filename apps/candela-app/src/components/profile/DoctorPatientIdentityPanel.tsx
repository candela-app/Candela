'use client';

import { useEffect, useState, type ReactNode } from 'react';
import {
  GUARDIAN_RELATIONSHIP_OPTIONS,
  PROFILE_GENDER_OPTIONS,
  PROFILE_LANGUAGE_OPTIONS,
  ageFromIsoDate,
  describeMissingFields,
  type PatientIdentityProfile,
} from '@candela/shared';
import { ChevronRight } from 'lucide-react';
import { CopyButton } from '@/components/ui/CopyButton';

const CARD =
  'min-w-0 rounded-[13px] border border-shell-border bg-white p-[21px] shadow-[0_13px_34px_-13px_rgba(15,23,42,0.45)] max-sm:p-4 max-sm:shadow-none';
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand';

function optionLabel(
  options: ReadonlyArray<{ value: string; label: string }>,
  value: string | null | undefined,
): string {
  if (!value) return '';
  return options.find((o) => o.value === value)?.label ?? value;
}

function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}

function patientCodeFromId(id: string): string {
  const compact = id.replace(/-/g, '').slice(0, 6).toUpperCase();
  return `PAT-${compact || '------'}`;
}

function trialText({ active, daysRemaining, startedAt }: PatientIdentityProfile['trial']): string {
  if (!active) return startedAt ? 'Trial ended' : '';
  if (daysRemaining == null) return 'On trial';
  return `Trial: ${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'} left`;
}

function SkeletonBar({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-[8px] bg-slate-200/90 ${className}`} />;
}

function Photo({ url, initial }: { url: string | null; initial: string }) {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => setLoaded(false), [url]);
  return (
    <div className="flex size-[72px] shrink-0 items-center justify-center overflow-hidden rounded-[13px] border border-shell-border bg-shell-hover sm:size-[112px]">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(true)}
          className={`size-full object-cover object-top transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
      ) : (
        <span aria-hidden className="text-[24px] font-semibold text-shell-muted">
          {initial}
        </span>
      )}
    </div>
  );
}

export type IdentitySummaryStat = { label: string; value: string; onClick: () => void };

function ContactRow({ label, value, href, note }: { label: string; value: string | null; href?: string; note?: string }) {
  if (!value) return null;
  return (
    <div className="flex min-h-[48px] items-center justify-between gap-3 py-1">
      <div className="min-w-0">
        <dt className="text-[12px] leading-4 text-shell-muted">{label}</dt>
        <dd className="break-words text-[14px] font-semibold leading-5 text-shell-text">
          {href ? (
            <a href={href} className={`-my-2.5 inline-block max-w-full rounded-[4px] py-2.5 text-brand hover:underline ${FOCUS}`}>
              {value}
            </a>
          ) : (
            value
          )}
          {note ? <span className="font-medium text-shell-muted"> · {note}</span> : null}
        </dd>
      </div>
      {href ? <CopyButton text={value} label={label} iconSize={15} /> : null}
    </div>
  );
}

/** Who the Spark is, how they practise, and how to reach them. Empty details are named once, not shown as rows. */
export function DoctorPatientIdentityPanel({
  patientId,
  stats,
  lastPlayed,
  profile,
  profileLoading,
  onRetry,
  fallbackName,
}: {
  patientId: string;
  stats: IdentitySummaryStat[];
  /** One line about the newest session. */
  lastPlayed: string;
  profile: PatientIdentityProfile | null;
  profileLoading: boolean;
  onRetry: () => void;
  /** Name to show before profile loads. */
  fallbackName: string;
}) {
  const initial = (profile?.name || fallbackName).trim().charAt(0).toUpperCase() || '?';
  const code = patientCodeFromId(patientId);

  let about: ReactNode = null;
  if (profile) {
    const age = profile.dateOfBirth ? ageFromIsoDate(profile.dateOfBirth) : null;
    const who = [
      age != null ? `${age} years` : '',
      optionLabel(PROFILE_GENDER_OPTIONS, profile.gender),
      optionLabel(PROFILE_LANGUAGE_OPTIONS, profile.preferredLanguage),
    ].filter(Boolean);
    const place = [profile.city, profile.state, profile.country].filter(Boolean).join(', ');
    about = (
      <>
        {who.length ? <p className="text-[15px] font-semibold leading-6 text-shell-text">{who.join(' · ')}</p> : null}
        {profile.dateOfBirth ? <p>Born {formatDate(profile.dateOfBirth)}</p> : null}
        {place ? <p>{place}</p> : null}
      </>
    );
  } else if (profileLoading) {
    about = (
      <div className="space-y-2 pb-1">
        <SkeletonBar className="h-4 w-[160px] max-w-full" />
        <SkeletonBar className="h-3 w-[120px]" />
      </div>
    );
  }
  const trial = profile ? trialText(profile.trial) : '';

  return (
    <div className="grid items-start gap-[21px] max-sm:gap-3 lg:grid-cols-[3fr_2fr]" aria-busy={profileLoading}>
      <section aria-label="About" className={CARD}>
        <div className="flex items-start gap-4">
          <Photo url={profile?.profilePhotoUrl ?? null} initial={initial} />
          <div className="min-w-0 flex-1 text-[13px] leading-5 text-shell-muted">
            {about}
            <p className="flex flex-wrap items-center gap-x-1.5">
              <span>
                Spark ID <span className="font-mono text-shell-text">{code}</span>
              </span>
              <CopyButton text={code} label="Spark ID" iconSize={13} />
            </p>
            {trial ? <p>{trial}</p> : null}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 border-t border-shell-border pt-3">
          {stats.map(({ label, value, onClick }) => (
            <button
              key={label}
              type="button"
              onClick={onClick}
              className={`min-w-0 cursor-pointer rounded-[10px] py-1 text-left hover:bg-shell-subtle ${FOCUS}`}
            >
              <span className="flex items-center gap-0.5 whitespace-nowrap text-[20px] font-semibold leading-7 tabular-nums text-shell-text sm:text-[24px] sm:leading-8">
                {value}
                <ChevronRight aria-hidden className="size-4 shrink-0 text-shell-muted" />
              </span>
              <span className="block whitespace-nowrap text-[12px] leading-4 text-shell-muted sm:text-[13px]">{label}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-[13px] leading-5 text-shell-muted">{lastPlayed}</p>
      </section>

      <section aria-labelledby="spark-contact" className={CARD}>
        <h2 id="spark-contact" className="text-[16px] font-semibold leading-6 text-shell-text">
          Contact
        </h2>
        {profile ? (
          <>
            <dl className="mt-1 divide-y divide-shell-border">
              <ContactRow label="Phone" value={profile.phone} href={`tel:${profile.phone?.replace(/[^+\d]/g, '')}`} />
              <ContactRow label="Email" value={profile.email} href={`mailto:${profile.email}`} />
              <ContactRow
                label="Guardian"
                value={profile.guardianName}
                note={optionLabel(GUARDIAN_RELATIONSHIP_OPTIONS, profile.guardianRelationship)}
              />
              <ContactRow
                label="Guardian’s phone"
                value={profile.guardianPhone}
                href={`tel:${profile.guardianPhone?.replace(/[^+\d]/g, '')}`}
              />
            </dl>
            {profile.completion.missingFields.length > 0 ? (
              <p className="mt-2 rounded-[10px] bg-amber-50 px-3 py-2 text-[13px] leading-5 text-amber-900">
                Not filled in yet: {describeMissingFields(profile.completion.missingFields)}.
              </p>
            ) : null}
          </>
        ) : profileLoading ? (
          <div className="mt-3 space-y-4" aria-hidden>
            {[0, 1, 2].map((row) => (
              <SkeletonBar key={row} className="h-8 w-full" />
            ))}
          </div>
        ) : (
          <div role="alert" className="mt-1 text-[13px] leading-5 text-shell-muted">
            <p>Could not load this Spark’s details.</p>
            <button
              type="button"
              onClick={onRetry}
              className={`min-h-[40px] cursor-pointer font-semibold text-brand hover:underline ${FOCUS}`}
            >
              Try again
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
