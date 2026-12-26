'use client';

import type { PlatformSettings } from '@candela/shared';
import { Badge, PageHeading } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { Loaded } from './Loaded';

const hours = (value: number) => (value % 24 === 0 ? `${value / 24} day${value === 24 ? '' : 's'}` : `${value} hour${value === 1 ? '' : 's'}`);

export function SettingsPanel() {
  return (
    <>
      <PageHeading title="Settings" description="What is set up on the server. Passwords and keys are never shown." />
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
          const times = [
            ['Free trial', `${settings.trialDays} days`],
            ['Invitation link works for', hours(settings.invitationHours)],
            ['Password reset link works for', hours(settings.passwordResetHours)],
          ];
          return (
            <>
              <section className={`${styles.card} overflow-hidden`}>
                <h2 className="border-b border-[var(--doc-border)] px-5 py-4 text-[16px] font-semibold">Services</h2>
                <ul className="divide-y divide-[var(--doc-border)]">
                  {services.map((service) => (
                    <li key={service.name} className="flex items-start justify-between gap-4 px-5 py-4 text-[13px] leading-[21px]">
                      <div>
                        <p className="font-semibold">{service.name}</p>
                        <p className="text-[var(--doc-muted)]">{service.about}</p>
                        {service.on ? null : <p className="text-[var(--doc-warning-text)]">{service.fix}</p>}
                      </div>
                      <Badge tone={service.on ? 'success' : 'warning'}>{service.on ? 'Set up' : 'Not set up'}</Badge>
                    </li>
                  ))}
                </ul>
              </section>
              <section className={`${styles.card} overflow-hidden`}>
                <h2 className="border-b border-[var(--doc-border)] px-5 py-4 text-[16px] font-semibold">Times</h2>
                <dl className="divide-y divide-[var(--doc-border)] text-[13px]">
                  {times.map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4 px-5 py-3.5">
                      <dt className="text-[var(--doc-muted)]">{label}</dt>
                      <dd className="font-semibold">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
              <p className="text-[13px] text-[var(--doc-muted)]">Services are changed in the server’s own settings, on Render.</p>
            </>
          );
        }}
      </Loaded>
    </>
  );
}
