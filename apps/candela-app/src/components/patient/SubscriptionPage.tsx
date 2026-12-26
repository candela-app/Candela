'use client';

import type { PatientTrialStatus } from '@candela/shared';
import { Badge } from '@/components/admin/AdminUi';
import { GoalRing } from '@/components/super-admin/Charts';
import { CARD, PatientPageFrame, longDate } from './PatientUi';

export function SubscriptionPage({ trial }: { trial: PatientTrialStatus | undefined }) {
  const { startedAt, endsAt, active, daysRemaining } = trial ?? {};
  const length = startedAt && endsAt ? Date.parse(endsAt) - Date.parse(startedAt) : 0;
  const used = length > 0 ? Math.min(100, Math.max(0, ((Date.now() - Date.parse(startedAt!)) / length) * 100)) : 0;
  return (
    <PatientPageFrame title="Subscription" description="Your free trial.">
      <section className={`${CARD} max-w-[620px]`}>
        {startedAt && endsAt ? (
          <>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[16px] font-semibold">Free trial</h2>
              <Badge tone={active ? 'success' : 'neutral'}>{active ? 'Active' : 'Ended'}</Badge>
            </div>
            {active ? (
              <div className="mt-5 flex items-center gap-5">
                <GoalRing value={Math.round(used)} target={100} label="Part of the trial used" className="size-[104px]">
                  <span className="block text-center text-[26px] font-semibold leading-none">{daysRemaining ?? 0}</span>
                </GoalRing>
                <p className="text-[15px] font-semibold">{daysRemaining === 1 ? 'day left' : 'days left'}</p>
              </div>
            ) : (
              <p className="mt-3 text-[28px] font-semibold leading-tight">Trial ended</p>
            )}
            <dl className="mt-4 grid grid-cols-2 gap-4 text-[13px]">
              <div>
                <dt className="text-[var(--doc-muted)]">Started</dt>
                <dd className="font-semibold">{longDate(startedAt)}</dd>
              </div>
              <div>
                <dt className="text-[var(--doc-muted)]">{active ? 'Ends' : 'Ended'}</dt>
                <dd className="font-semibold">{longDate(endsAt)}</dd>
              </div>
            </dl>
          </>
        ) : (
          <p className="text-[14px]">There is no free trial on this account.</p>
        )}
        <p className="mt-5 border-t border-[var(--doc-border)] pt-4 text-pretty text-[13px] leading-[21px] text-[var(--doc-muted)]">
          Paid plans are not available yet, and the app cannot take payments.
        </p>
      </section>
    </PatientPageFrame>
  );
}
