'use client';

import { ACCOUNT_SEARCH_LIMIT, ACCOUNT_SEARCH_MIN, type PlatformAccount, type UserRole } from '@candela/shared';
import { FormEvent, useState } from 'react';
import { AdminDialog } from '@/components/admin/AdminDialog';
import { formatDate } from '@/components/admin/admin-types';
import { Badge, DANGER_BTN, EmptyCard } from '@/components/admin/AdminUi';
import { SearchInput } from '@/components/common/SearchInput';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { api, withEmergencyReason } from '@/lib/api';
import { useStaffAccess } from '@/lib/use-staff-access';
import { useToast } from '@/lib/toast-context';
import { messageOf } from './Loaded';
import { ReasonDialog } from './ReasonDialog';
import { ReasonForm } from './ReasonForm';
import { Facts, Initials, Row, Rows, ScreenHeading } from './SuperAdminUi';

const ROLES: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  employee: 'Kandela employee',
  admin: 'Hospital admin',
  doctor: 'Doctor',
  patient: 'Spark',
};

type ActionId = 'invite' | 'reset' | 'sign_out' | 'delete';

interface AccountAction {
  label: string;
  title: string;
  description: string;
  path: string;
  method: 'POST' | 'DELETE';
  done: string;
  sendsEmail?: boolean;
}

function describeAction(id: ActionId, account: PlatformAccount): AccountAction {
  const address = account.email ?? 'their email address';
  const base = `/api/super-admin/accounts/${account.id}`;
  switch (id) {
    case 'invite':
      return {
        label: 'Send invitation again',
        title: `Send ${account.name} a new invitation?`,
        description: `We email ${address} a link to activate the account. Earlier links stop working.`,
        path: `${base}/invitations/resend`,
        method: 'POST',
        done: `Invitation sent to ${address}`,
        sendsEmail: true,
      };
    case 'reset':
      return {
        label: 'Send password reset link',
        title: `Send ${account.name} a password reset link?`,
        description: `We email ${address} a link to choose a new password. The current password works until they do.`,
        path: `${base}/password-reset`,
        method: 'POST',
        done: `Reset link sent to ${address}`,
        sendsEmail: true,
      };
    case 'sign_out':
      return {
        label: 'Sign out everywhere',
        title: `Sign ${account.name} out everywhere?`,
        description: 'Every phone and browser is signed out now. They can sign in again with the same password.',
        path: `${base}/sign-out`,
        method: 'POST',
        done: `${account.name} was signed out everywhere`,
      };
    case 'delete':
      return {
        label: 'Delete doctor account',
        title: `Delete ${account.name}?`,
        description:
          'This removes the doctor’s account and DocID everywhere and cannot be undone. Sparks keep their accounts and results, but have no doctor until their hospital gives them one.',
        path: `/api/admin/doctors/${account.id}`,
        method: 'DELETE',
        done: 'Doctor account deleted',
      };
  }
}

/** Invitations to employees are sent from the Team page. Deleting a doctor is only for Super Admin. */
function actionsFor(account: PlatformAccount, isSuperAdmin: boolean): ActionId[] {
  if (account.role === 'super_admin') return account.hasPassword ? ['reset'] : [];
  return [
    ...(account.invitationPending && account.role !== 'employee' ? (['invite'] as const) : []),
    ...(account.hasPassword ? (['reset'] as const) : []),
    ...(account.invitationPending ? [] : (['sign_out'] as const)),
    ...(account.role === 'doctor' && isSuperAdmin ? (['delete'] as const) : []),
  ];
}

function signInMethod(account: PlatformAccount): string {
  const methods = [account.hasPassword ? 'Password' : '', account.hasGoogle ? 'Google' : ''].filter(Boolean);
  return methods.join(' and ') || 'None yet';
}

export function AccountsPanel() {
  const toast = useToast();
  const { isSuperAdmin, can, showContact } = useStaffAccess();
  const canHelp = can('accounts', 'manage');
  const [reason, setReason] = useState('');
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ query: string; accounts: PlatformAccount[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<PlatformAccount | null>(null);
  const [action, setAction] = useState<ActionId | null>(null);

  async function search(query: string) {
    const accounts = await api<PlatformAccount[]>(
      `/api/super-admin/accounts?q=${encodeURIComponent(query)}`,
      withEmergencyReason(reason),
    );
    setFound({ query, accounts });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const query = text.trim();
    if (query.length < ACCOUNT_SEARCH_MIN) {
      setError(`Type at least ${ACCOUNT_SEARCH_MIN} letters.`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await search(query);
    } catch (err) {
      setError(messageOf(err, 'We could not search. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  const heading = (
    <ScreenHeading title="Users and access" description="Find a person’s account and help them get back in. Hospitals are not shown." />
  );
  if (!reason && isSuperAdmin) {
    return (
      <>
        {heading}
        <ReasonForm
          title="Why do you need to look up accounts?"
          description="The search shows names and email addresses, so each search is recorded with your reason."
          reasons={['Someone cannot sign in', 'Support request', 'Security check']}
          action="Continue"
          onSubmit={async (value) => setReason(value)}
        />
      </>
    );
  }

  const chosen = open && action ? describeAction(action, open) : null;
  return (
    <>
      {heading}
      <form onSubmit={submit} className="flex items-center gap-2">
        <SearchInput
          value={text}
          onChange={setText}
          placeholder={showContact ? 'Name or email' : 'Name'}
          className="min-w-0 flex-1 sm:max-w-80"
          aria-label={showContact ? 'Search accounts by name or email' : 'Search accounts by name'}
        />
        <button type="submit" disabled={busy} className={styles.primaryBtn}>
          {busy ? 'Searching…' : 'Search'}
        </button>
      </form>
        {isSuperAdmin ? (
          <p className="text-[13px] text-[var(--doc-muted)]">
            Reason: {reason}{' '}
            <button
              type="button"
              onClick={() => {
                setReason('');
                setFound(null);
              }}
              className="cursor-pointer font-semibold text-[var(--doc-primary)] hover:underline"
            >
              Change
            </button>
          </p>
        ) : null}
      {error ? (
        <p role="alert" className="text-[13px] text-[var(--doc-error-text)]">
          {error}
        </p>
      ) : null}

      {!found ? null : found.accounts.length === 0 ? (
        <EmptyCard>No account matches “{found.query}”.</EmptyCard>
      ) : (
        <>
          <Rows label="Accounts found">
            {found.accounts.map((account) => (
              <li key={account.id}>
                <Row
                  title={account.name}
                  line={account.email ? `${ROLES[account.role]} · ${account.email}` : ROLES[account.role]}
                  lead={<Initials name={account.name} />}
                  end={account.invitationPending ? <Badge tone="warning">Invited</Badge> : null}
                  onOpen={() => setOpen(account)}
                />
              </li>
            ))}
          </Rows>
          {found.accounts.length === ACCOUNT_SEARCH_LIMIT ? (
            <p className="text-[13px] text-[var(--doc-muted)]">
              Only the first {ACCOUNT_SEARCH_LIMIT} matches are shown. Type more of the name or email.
            </p>
          ) : null}
        </>
      )}

      {open && !chosen ? (
        <AdminDialog title={open.name} onClose={() => setOpen(null)}>
          <Facts
            items={[
              ['Role', ROLES[open.role]],
              ['Email', open.email],
              ['Signs in with', open.invitationPending ? 'Invitation not accepted' : signInMethod(open)],
              ['Last used', open.lastSeenAt ? formatDate(open.lastSeenAt) : 'Never'],
            ]}
          />
          <div className="mt-4 space-y-2">
            {(canHelp ? actionsFor(open, isSuperAdmin) : []).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setAction(id)}
                className={`${id === 'delete' ? DANGER_BTN : styles.secondaryBtn} w-full justify-center`}
              >
                {describeAction(id, open).label}
              </button>
            ))}
          </div>
          <div className="mt-5 flex justify-end">
            <button type="button" onClick={() => setOpen(null)} className={styles.secondaryBtn}>
              Close
            </button>
          </div>
        </AdminDialog>
      ) : null}

      {chosen ? (
        <ReasonDialog
          title={chosen.title}
          description={chosen.description}
          action={chosen.label}
          danger={action === 'delete'}
          initialReason={action === 'delete' ? '' : reason}
          onClose={() => setAction(null)}
          onSubmit={async (value) => {
            const result = await api<{ emailSent?: boolean }>(chosen.path, withEmergencyReason(value, { method: chosen.method }));
            if (chosen.sendsEmail && !result.emailSent) toast.error('The email could not be sent. Please try again shortly.');
            else toast.success(chosen.done);
            setAction(null);
            setOpen(null);
            if (found) await search(found.query).catch(() => undefined);
          }}
        />
      ) : null}
    </>
  );
}
