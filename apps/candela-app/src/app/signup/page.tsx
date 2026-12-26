'use client';

import { useAuth, roleHomePath } from '@/lib/auth-context';
import { useToast } from '@/lib/toast-context';
import { ApiError, api } from '@/lib/api';
import { AuthShell, Field, PrimaryButton } from '@/components/auth/AuthForm';
import { AuthDivider, GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { ScreenLoader } from '@/components/common/ScreenLoader';
import type { SessionUser } from '@candela/shared';
import { PHONE_ERROR_MESSAGE, isE164Phone, isGoogleAuthInvitationRequired, normalizePhoneInput } from '@candela/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { storeGoogleInvitationAcceptance } from '@/lib/google-invitation';
import { FormEvent, useEffect, useState } from 'react';

export default function SignupPage() {
  const router = useRouter();
  const { session, loading, applySession } = useAuth();
  const toast = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [redirecting, setRedirecting] = useState(false);

  useEffect(() => {
    if (!loading && session) {
      setRedirecting(true);
      router.replace(roleHomePath(session.user.role));
    }
  }, [loading, session, router]);

  /** One problem at a time, in the order of the form. */
  function firstProblem(): string {
    if (!name.trim()) return 'Enter your name';
    if (!isE164Phone(normalizePhoneInput(phone))) return PHONE_ERROR_MESSAGE;
    if (!email.trim()) return 'Enter your email address';
    if (password.length < 8) return 'Use at least 8 characters for the password';
    return '';
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const problem = firstProblem();
    setError(problem);
    if (problem) return;
    setSubmitting(true);
    try {
      const next = await api<SessionUser>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ name, phone, email, password }),
      });
      setRedirecting(true);
      applySession(next);
      toast.success('Account created successfully! Welcome to Kandela.');
      router.replace(roleHomePath(next.user.role));
    } catch (err) {
      setSubmitting(false);
      const msg = err instanceof ApiError ? err.message : 'Could not create account';
      setError(msg);
      toast.error(msg);
    }
  }

  async function onGoogle(accessToken: string) {
    setError('');
    setGoogleBusy(true);
    try {
      const next = await api<SessionUser | import('@candela/shared').GoogleAuthInvitationRequiredResponse>(
        '/api/auth/google',
        {
          method: 'POST',
          body: JSON.stringify({ accessToken }),
        },
      );
      if (isGoogleAuthInvitationRequired(next)) {
        storeGoogleInvitationAcceptance({
          acceptanceToken: next.acceptanceToken,
          invitation: next.invitation,
          message: next.message,
        });
        toast.success(next.message);
        router.replace('/accept-google-invitation');
        return;
      }
      setRedirecting(true);
      applySession(next);
      toast.success('Account created successfully! Welcome to Kandela.');
      if (next.isNewUser && next.user.role === 'patient') {
        router.replace('/dashboard?welcome=1');
      } else {
        router.replace(roleHomePath(next.user.role));
      }
    } catch (err) {
      setGoogleBusy(false);
      const msg = err instanceof ApiError ? err.message : 'Could not continue with Google';
      setError(msg);
      toast.error(msg);
    }
  }

  if (loading || session || redirecting) {
    return <ScreenLoader />;
  }

  return (
    <AuthShell title="User registration">
      <form onSubmit={onSubmit}>
        <Field label="Name" value={name} onChange={setName} autoComplete="name" />
        <Field label="Phone" type="tel" value={phone} onChange={setPhone} autoComplete="tel" />
        <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" />
        <Field
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
        />
        {error && <p role="alert" className="text-sm text-red-600 font-medium mb-3">{error}</p>}
        <PrimaryButton disabled={submitting || googleBusy}>{submitting ? 'Creating…' : 'Create account'}</PrimaryButton>
      </form>
      <AuthDivider />
      <GoogleSignInButton disabled={submitting} busy={googleBusy} onAccessToken={onGoogle} />
      <p className="text-sm text-shell-muted mt-6 text-center">
        Already have an account?{' '}
        <Link href="/login" className="text-brand font-semibold hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
