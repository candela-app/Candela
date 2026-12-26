'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { describeMissingFields, type MeProfileResponse, type ProfileCompletionStatus } from '@candela/shared';
import { UserIcon } from '@/components/icons/VectorIcons';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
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

export function ProfileCompletionBanner() {
  const { session, loading } = useAuth();
  const [completion, setCompletion] = useState<ProfileCompletionStatus | null>(null);
  const [visible, setVisible] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (loading || !session) {
      setVisible(false);
      setCompletion(null);
      return;
    }
    const role = session.user.role;
    if (role === 'super_admin') {
      setVisible(false);
      return;
    }
    if (isProfilePromptDismissed(session.user.id)) {
      setVisible(false);
      return;
    }

    let cancelled = false;
    setChecking(true);
    void (async () => {
      try {
        const me = await api<MeProfileResponse>('/api/me/profile');
        if (cancelled) return;
        const status =
          me.role === 'patient' || me.role === 'doctor'
            ? me.profile.completion
            : me.role === 'admin'
              ? me.profile?.completion ?? null
              : null;
        setCompletion(status);
        setVisible(Boolean(status && !status.profileComplete));
      } catch {
        if (!cancelled) {
          setVisible(false);
          setCompletion(null);
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loading, session]);

  if (!session || checking || !visible || !completion || completion.profileComplete) {
    return null;
  }

  const role = session.user.role;

  return (
    <section
      aria-label="Finish your profile"
      className="mx-[13px] mb-[8px] mt-[5px] flex flex-col gap-[13px] rounded-[13px] border border-brand-border bg-white px-[21px] py-[13px] shadow-[0_8px_24px_-16px_rgba(15,23,42,0.35)] sm:flex-row sm:items-center"
    >
      <div className="flex min-w-0 flex-1 items-center gap-[13px]">
        <span className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
          <UserIcon className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[14px] font-semibold leading-[21px] text-shell-text">Finish your {labelFor(role)}</p>
          <p className="text-[13px] leading-[21px] text-shell-muted">
            Still to add: {describeMissingFields(completion.missingFields, 3) || 'a few details'}.
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-[8px]">
        <Link
          href={profileHref(role)}
          className="rounded-[10px] bg-brand px-[16px] py-[9px] text-[13px] font-semibold text-white transition hover:bg-brand-hover"
        >
          Complete profile
        </Link>
        <button
          type="button"
          className="rounded-[10px] px-[13px] py-[9px] text-[13px] font-semibold text-shell-muted transition hover:bg-shell-hover hover:text-shell-text"
          onClick={() => {
            dismissProfilePrompt(session.user.id);
            setVisible(false);
          }}
        >
          Remind me later
        </button>
      </div>
    </section>
  );
}
