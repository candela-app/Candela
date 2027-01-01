'use client';

import type { PlatformSettings } from '@candela/shared';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { AnswerCard } from '@/components/common/AnswerCard';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { Loaded } from './Loaded';
import { Facts, ScreenHeading } from './SuperAdminUi';

const hours = (value: number) => (value % 24 === 0 ? `${value / 24} day${value === 24 ? '' : 's'}` : `${value} hour${value === 1 ? '' : 's'}`);

export function SettingsPanel() {
  return (
    <>
      <ScreenHeading title="Settings" description="What is set up on the server. Passwords and keys are never shown." />
      <Loaded<PlatformSettings> path="/api/super-admin/settings">
        {(settings) => {
          const services = [
            {
              name: 'Email',
              on: settings.email.on && settings.email.senderSet,
              about: 'Invitations, password resets and notices.',
              fix: 'Set MAIL_TRANSPORT, MAIL_FROM and the SMTP values.',
            },
            {
              name: 'Contact form inbox',
              on: settings.contactInbox,
              about: 'Messages from the website’s contact page.',
              fix: 'Set CONTACT_INBOX_EMAIL.',
            },
            {
              name: 'Error alerts',
              on: settings.errorAlerts,
              about: 'An email when something breaks in the app or the server.',
              fix: 'Set ERROR_ALERT_EMAIL.',
            },
            {
              name: 'Google sign-in',
              on: settings.googleSignIn,
              about: 'The “Continue with Google” button.',
              fix: 'Set the GOOGLE_CLIENT_ID values.',
            },
            {
              name: 'Photo storage',
              on: settings.photoStorage,
              about: 'Profile photos, hospital logos and familiar faces.',
              fix: 'Set SUPABASE_URL and SUPABASE_SECRET_KEY.',
            },
          ];
          const times: Array<[string, string]> = [
            ['Free trial', `${settings.trialDays} days`],
            ['Invitation link works for', hours(settings.invitationHours)],
            ['Password reset link works for', hours(settings.passwordResetHours)],
          ];
          const missing = services.filter(({ on }) => !on);
          const ready = services.filter(({ on }) => on);
          return (
            <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
              <AnswerCard
                topic="Services"
                answer={
                  missing.length === 0
                    ? 'Everything is set up'
                    : `${missing.length} of ${services.length} ${missing.length === 1 ? 'is' : 'are'} not set up`
                }
              >
                <ul className="mt-2 divide-y divide-[var(--doc-border)]">
                  {missing.map(({ name, about, fix }) => (
                    <li key={name} className="flex gap-3 py-3">
                      <CircleAlert aria-hidden className="mt-px size-[18px] shrink-0 text-[var(--doc-warning-text)]" />
                      <div className="min-w-0 text-[13px] leading-5">
                        <p className="text-[14px] font-semibold">{name}</p>
                        <p className="text-[var(--doc-muted)]">{about}</p>
                        <p className="break-words text-[var(--doc-warning-text)]">{fix}</p>
                      </div>
                    </li>
                  ))}
                  {ready.map(({ name }) => (
                    <li key={name} className="flex min-h-[44px] items-center gap-3 py-2">
                      <CircleCheck aria-hidden className="size-[18px] shrink-0 text-[var(--doc-success-text)]" />
                      <span className="flex-1 text-[14px] font-medium">{name}</span>
                      <span className="text-[13px] text-[var(--doc-muted)]">Set up</span>
                    </li>
                  ))}
                </ul>
                {missing.length > 0 ? (
                  <p className="mt-2 text-[13px] text-[var(--doc-muted)]">Change these in the server’s settings on Render.</p>
                ) : null}
              </AnswerCard>
              <section aria-label="Times" className={`${styles.card} px-4 pb-2 pt-4 sm:px-6`}>
                <h2 className="text-[13px] font-medium text-[var(--doc-muted)]">Times</h2>
                <Facts items={times} />
              </section>
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
