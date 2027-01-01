'use client';

import { SUPER_ADMIN_ROLE_ID, SUPER_ADMIN_ROLE_NAME, type Employee, type StaffRole, type Team } from '@candela/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { AdminDialog } from '@/components/admin/AdminDialog';
import { formatDate } from '@/components/admin/admin-types';
import { Badge, DANGER_BTN, FilterTabs } from '@/components/admin/AdminUi';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { AddEmployeeDialog, ChangeRoleDialog, DeleteRoleDialog, MakeInactiveDialog } from './EmployeeDialogs';
import { Loaded, messageOf } from './Loaded';
import { RoleDialog } from './RoleDialog';
import { Facts, Initials, Row, Rows, ScreenHeading } from './SuperAdminUi';
import { TEAM_PATH, peopleWith, roleName, roleSummary } from './team';

type View = 'employees' | 'roles';
type Open =
  | { kind: 'add' }
  | { kind: 'employee'; id: string }
  | { kind: 'change_role' | 'make_inactive'; employee: Employee }
  | { kind: 'role'; role: StaffRole | null }
  | { kind: 'view_role' | 'delete_role'; role: StaffRole };

function statusOf(person: Employee): string {
  if (person.inactiveAt) return `Inactive since ${formatDate(person.inactiveAt)}`;
  if (person.invitationPending) return 'Invitation not accepted';
  return person.lastSeenAt ? `Last used ${formatDate(person.lastSeenAt)}` : 'Never signed in';
}

function TeamLists({ team, reload }: { team: Team; reload: () => Promise<void> }) {
  const toast = useToast();
  const [view, setView] = useState<View>('employees');
  const [open, setOpen] = useState<Open | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const close = () => setOpen(null);
  const openPerson = open?.kind === 'employee' ? team.employees.find(({ id }) => id === open.id) : undefined;
  // Inactive people last. The server sends names in order.
  const people = [...team.employees.filter((item) => !item.inactiveAt), ...team.employees.filter((item) => item.inactiveAt)];

  async function run(person: Employee, action: () => Promise<void>) {
    setBusyId(person.id);
    try {
      await action();
    } catch (err) {
      toast.error(messageOf(err, 'This could not be changed. Please try again.'));
    } finally {
      setBusyId(null);
    }
  }

  const sendAgain = (person: Employee) =>
    run(person, async () => {
      const { emailSent } = await api<{ emailSent: boolean }>(`${TEAM_PATH}/employees/${person.id}/invitations/resend`, {
        method: 'POST',
      });
      if (emailSent) toast.success(`Invitation sent to ${person.email}. Earlier links no longer work.`);
      else toast.error('The email could not be sent. Please try again later.');
    });

  const makeActive = (person: Employee) =>
    run(person, async () => {
      await api(`${TEAM_PATH}/employees/${person.id}/active`, { method: 'POST' });
      toast.success(
        person.invitationPending
          ? `${person.name} is active again. Send the invitation again, because earlier links no longer work.`
          : `${person.name} is active again, and can sign in with the same password.`,
      );
      await reload();
    });

  return (
    <>
      <ScreenHeading
        title="Team"
        description="People who work for Kandela, and what each role can open."
        action={
          <button
            type="button"
            onClick={() => setOpen(view === 'employees' ? { kind: 'add' } : { kind: 'role', role: null })}
            className={styles.primaryBtn}
          >
            <Plus className="size-4" />
            {view === 'employees' ? 'Add employee' : 'Add role'}
          </button>
        }
      />
      <FilterTabs
        label="Employees or roles"
        value={view}
        onChange={setView}
        options={[
          { value: 'employees', label: 'Employees', count: team.employees.length },
          { value: 'roles', label: 'Roles', count: team.roles.length + 1 },
        ]}
      />

      {view === 'employees' ? (
        <Rows label="Employees">
          {people.map((person) => (
            <li key={person.id}>
              <Row
                title={
                  <>
                    {person.name}
                    {person.isYou ? <span className="font-normal text-[var(--doc-muted)]"> (you)</span> : null}
                  </>
                }
                line={roleName(team.roles, person.roleId)}
                lead={<Initials name={person.name} quiet={person.inactiveAt !== null} />}
                end={
                  person.inactiveAt ? (
                    <Badge tone="neutral">Inactive</Badge>
                  ) : person.invitationPending ? (
                    <Badge tone="warning">Invited</Badge>
                  ) : null
                }
                onOpen={() => setOpen({ kind: 'employee', id: person.id })}
              />
            </li>
          ))}
        </Rows>
      ) : (
        <Rows label="Roles">
          <li>
            <Row title={SUPER_ADMIN_ROLE_NAME} line="Opens everything. Cannot be changed." end={<People count={peopleWith(team, SUPER_ADMIN_ROLE_ID)} />} />
          </li>
          {team.roles.map((role) => (
            <li key={role.id}>
              <Row
                title={role.name}
                line={roleSummary(role)}
                end={<People count={peopleWith(team, role.id)} />}
                onOpen={() => setOpen({ kind: 'view_role', role })}
              />
            </li>
          ))}
        </Rows>
      )}

      {openPerson ? (
        <AdminDialog title={openPerson.name} busy={busyId !== null} onClose={close}>
          <Facts
            items={[
              ['Role', roleName(team.roles, openPerson.roleId)],
              ['Email', openPerson.email],
              ['Status', statusOf(openPerson)],
            ]}
          />
          {openPerson.canChange ? null : (
            <p className="mt-2 text-[13px] text-[var(--doc-muted)]">
              {openPerson.isYou ? 'You cannot change your own account here.' : 'Set up on the server, so it cannot be changed here.'}
            </p>
          )}
          <div className="mt-4 space-y-2 [&>button]:min-h-[44px] [&>button]:w-full">
            {!openPerson.canChange ? null : openPerson.inactiveAt ? (
              <button type="button" disabled={busyId !== null} onClick={() => void makeActive(openPerson)} className={styles.primaryBtn}>
                {busyId ? 'Saving…' : 'Make active again'}
              </button>
            ) : (
              <>
                {openPerson.invitationPending ? (
                  <button type="button" disabled={busyId !== null} onClick={() => void sendAgain(openPerson)} className={styles.primaryBtn}>
                    {busyId ? 'Sending…' : 'Send invitation again'}
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => setOpen({ kind: 'change_role', employee: openPerson })}
                  className={styles.secondaryBtn}
                >
                  Change role
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => setOpen({ kind: 'make_inactive', employee: openPerson })}
                  className={DANGER_BTN}
                >
                  Make inactive
                </button>
              </>
            )}
            <button type="button" disabled={busyId !== null} onClick={close} className={styles.secondaryBtn}>
              Close
            </button>
          </div>
        </AdminDialog>
      ) : null}
      {open?.kind === 'view_role' ? (
        <AdminDialog title={open.role.name} description={roleSummary(open.role)} onClose={close}>
          <div className="space-y-2 [&>button]:min-h-[44px] [&>button]:w-full">
            <button type="button" onClick={() => setOpen({ kind: 'role', role: open.role })} className={styles.primaryBtn}>
              Change role
            </button>
            <button type="button" onClick={() => setOpen({ kind: 'delete_role', role: open.role })} className={DANGER_BTN}>
              Delete role
            </button>
            <button type="button" onClick={close} className={styles.secondaryBtn}>
              Close
            </button>
          </div>
        </AdminDialog>
      ) : null}
      {open?.kind === 'add' ? <AddEmployeeDialog team={team} onClose={close} onDone={reload} /> : null}
      {open?.kind === 'change_role' ? (
        <ChangeRoleDialog team={team} employee={open.employee} onClose={close} onDone={reload} />
      ) : null}
      {open?.kind === 'make_inactive' ? (
        <MakeInactiveDialog team={team} employee={open.employee} onClose={close} onDone={reload} />
      ) : null}
      {open?.kind === 'role' ? (
        <RoleDialog role={open.role} people={open.role ? peopleWith(team, open.role.id) : 0} onClose={close} onSaved={reload} />
      ) : null}
      {open?.kind === 'delete_role' ? (
        <DeleteRoleDialog team={team} role={open.role} people={peopleWith(team, open.role.id)} onClose={close} onDone={reload} />
      ) : null}
    </>
  );
}

function People({ count }: { count: number }) {
  return (
    <span className="shrink-0 whitespace-nowrap text-[13px] tabular-nums text-[var(--doc-muted)]">
      {count === 1 ? '1 person' : `${count} people`}
    </span>
  );
}

export function TeamPanel() {
  return <Loaded<Team> path={TEAM_PATH}>{(team, reload) => <TeamLists team={team} reload={reload} />}</Loaded>;
}
