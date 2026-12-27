'use client';

import { ACCOUNT_SEARCH_LIMIT, ACCOUNT_SEARCH_MIN, type PlatformAccount, type UserRole } from '@candela/shared';
import { FormEvent, useState } from 'react';
import { AdminDialog } from '@/components/admin/AdminDialog';
import { formatDate } from '@/components/admin/admin-types';
import { Badge, DANGER_BTN, EmptyCard, PageHeading, TABLE_HEAD } from '@/components/admin/AdminUi';
import { SearchInput } from '@/components/common/SearchInput';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { api, withEmergencyReason } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { messageOf } from './Loaded';
import { ReasonDialog } from './ReasonDialog';
import { ReasonForm } from './ReasonForm';

const ROLES: Record<UserRole, string> = {
  super_admin: 'Super Admin',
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
  const base = `/api/super-admin/accounts/${account.id}`;
  switch (id) {
    case 'invite':
      return {
        label: 'Send invitation again',
        title: `Send ${account.name} a new invitation?`,
        description: `We email ${account.email} a link to activate the account. Earlier links stop working.`,
        path: `${base}/invitations/resend`,
        method: 'POST',
        done: `Invitation sent to ${account.email}`,
        sendsEmail: true,
      };
    case 'reset':
      return {
        label: 'Send password reset link',
        title: `Send ${account.name} a password reset link?`,
        description: `We email ${account.email} a link to choose a new password. The current password works until they do.`,
        path: `${base}/password-reset`,
        method: 'POST',
        done: `Reset link sent to ${account.email}`,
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

function actionsFor(account: PlatformAccount): ActionId[] {
  if (account.role === 'super_admin') return account.hasPassword ? ['reset'] : [];
  return [
    ...(account.invitationPending ? (['invite'] as const) : []),
    ...(account.hasPassword ? (['reset'] as const) : []),
    ...(account.invitationPending ? [] : (['sign_out'] as const)),
    ...(account.role === 'doctor' ? (['delete'] as const) : []),
  ];
}

function signInMethod(account: PlatformAccount): string {
  const methods = [account.hasPassword ? 'Password' : '', account.hasGoogle ? 'Google' : ''].filter(Boolean);
  return methods.join(' and ') || 'None yet';
}

export function AccountsPanel() {
  const toast = useToast();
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
    <PageHeading title="Users and access" description="Find a person’s account and help them get back in. Hospitals are not shown." />
  );
  if (!reason) {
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
      <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={text}
          onChange={setText}
          placeholder="Name or email"
          className="w-full sm:w-80"
          aria-label="Search accounts by name or email"
        />
        <button type="submit" disabled={busy} className={styles.primaryBtn}>
          {busy ? 'Searching…' : 'Search'}
        </button>
        <span className="text-[13px] text-[var(--doc-muted)]">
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
        </span>
      </form>
      {error ? (
        <p role="alert" className="text-[13px] text-[var(--doc-error-text)]">
          {error}
        </p>
      ) : null}

      {!found ? null : found.accounts.length === 0 ? (
        <EmptyCard>No account matches “{found.query}”.</EmptyCard>
      ) : (
        <>
          <div className={`${styles.card} overflow-x-auto`}>
            <table className={`w-full sm:min-w-[760px] text-left text-[13px] ${styles.phoneRows}`}>
              <thead className={TABLE_HEAD}>
                <tr>
                  {['Person', 'Role', 'Signs in with', 'Last used'].map((title) => (
                    <th key={title} scope="col" className="px-5 py-3 font-semibold">
                      {title}
                    </th>
                  ))}
                  <th scope="col" className="px-5 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--doc-border)]">
                {found.accounts.map((account) => (
                  <tr key={account.id}>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold">{account.name}</p>
                      <p className="break-all text-[12px] text-[var(--doc-muted)]">{account.email}</p>
                    </td>
                    <td data-label="Role" className="whitespace-nowrap px-5 py-3.5">{ROLES[account.role]}</td>
                    <td data-label="Signs in with" className="whitespace-nowrap px-5 py-3.5">
                      {account.invitationPending ? <Badge tone="warning">Invitation not accepted</Badge> : signInMethod(account)}
                    </td>
                    <td data-label="Last used" className="whitespace-nowrap px-5 py-3.5 text-[var(--doc-muted)]">
                      {account.lastSeenAt ? formatDate(account.lastSeenAt) : 'Never'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {actionsFor(account).length > 0 ? (
                        <button
                          type="button"
                          aria-label={`Help ${account.name}`}
                          onClick={() => setOpen(account)}
                          className={styles.secondaryBtn}
                        >
                          Help
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {found.accounts.length === ACCOUNT_SEARCH_LIMIT ? (
            <p className="text-[13px] text-[var(--doc-muted)]">
              Only the first {ACCOUNT_SEARCH_LIMIT} matches are shown. Type more of the name or email.
            </p>
          ) : null}
        </>
      )}

      {open && !chosen ? (
        <AdminDialog title={open.name} description={`${ROLES[open.role]} · ${open.email}`} onClose={() => setOpen(null)}>
          <div className="space-y-2">
            {actionsFor(open).map((id) => (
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
