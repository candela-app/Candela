'use client';

import Link from 'next/link';
import { useState } from 'react';
import { describeMissingFields, type MeProfileResponse } from '@candela/shared';
import { UserIcon } from '@/components/icons/VectorIcons';
import { useAuth } from '@/lib/auth-context';
import { useLoad } from '@/lib/use-load';
import { dismissProfilePrompt, isProfilePromptDismissed } from '@/lib/profile-prompt';

function profileHref(role: string): string {
  if (role === 'doctor') return '/doctor/profile';
  if (role === 'admin') return '/admin/organization-profile';
  return '/profile';
}

function labelFor(role: string): string {
  if (role === 'doctor') return 'professional profile';
  if (role === 'admin') return 'organisation profile';
  return 'profile';
}

/** `phoneRow` keeps it to one line on a phone, for pages that must fit the screen. */
export function ProfileCompletionBanner({ phoneRow = false }: { phoneRow?: boolean }) {
  const { session } = useAuth();
  const [closed, setClosed] = useState(false);
  const wanted = Boolean(session && !['super_admin', 'employee'].includes(session.user.role) && !closed && !isProfilePromptDismissed(session.user.id));
  const { data: me } = useLoad<MeProfileResponse>(wanted ? '/api/me/profile' : null);
  const completion =
    me?.role === 'patient' || me?.role === 'doctor'
      ? me.profile.completion
      : me?.role === 'admin'
        ? me.profile?.completion ?? null
        : null;

  if (!session || !wanted || !completion || completion.profileComplete) {
    return null;
  }

  const role = session.user.role;

  return (
    <section
      aria-label="Finish your profile"
      className={`mx-[13px] mb-[8px] mt-[5px] flex gap-[13px] rounded-[13px] border border-brand-border bg-white px-[21px] py-[13px] shadow-[0_8px_24px_-16px_rgba(15,23,42,0.35)] sm:flex-row sm:items-center ${
        phoneRow ? 'items-center max-sm:my-0 max-sm:px-3 max-sm:py-1' : 'flex-col'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-[13px]">
        <span className={`flex size-[34px] shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand ${phoneRow ? 'max-sm:hidden' : ''}`}>
          <UserIcon className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[14px] font-semibold leading-[21px] text-shell-text">Finish your {labelFor(role)}</p>
          <p className={`text-[13px] leading-[21px] text-shell-muted ${phoneRow ? 'max-sm:hidden' : ''}`}>
            Still to add: {describeMissingFields(completion.missingFields, 3) || 'a few details'}.
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-[8px]">
        <Link
          href={profileHref(role)}
          className="rounded-[10px] bg-brand px-[16px] py-[9px] text-[13px] font-semibold text-white transition hover:bg-brand-hover"
        >
          {phoneRow ? <span className="sm:hidden">Finish</span> : null}
          <span className={phoneRow ? 'max-sm:hidden' : ''}>Complete profile</span>
        </Link>
        <button
          type="button"
          className="rounded-[10px] px-[13px] py-[9px] text-[13px] font-semibold text-shell-muted transition hover:bg-shell-hover hover:text-shell-text"
          onClick={() => {
            dismissProfilePrompt(session.user.id);
            setClosed(true);
          }}
        >
          {phoneRow ? <span className="sm:hidden">Later</span> : null}
          <span className={phoneRow ? 'max-sm:hidden' : ''}>Remind me later</span>
        </button>
      </div>
    </section>
  );
}
