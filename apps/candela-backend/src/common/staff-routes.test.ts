import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { NO_PERMISSIONS, type StaffLevel, type StaffPage } from '@candela/shared';
import type { DataSource } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { SuperAdminAnnouncementsController, SuperAdminRecipientsController } from '../announcements/announcements.controller';
import { AdminController, DoctorController } from '../auth/role.controllers';
import { DocIdController } from '../docid/docid.controller';
import { HospitalAdminController } from '../hospital-admin/hospital-admin.controller';
import { SuperAdminController } from '../super-admin/super-admin.controller';
import { TeamController } from '../super-admin/team.controller';
import { RolesGuard } from './roles.guard';

const VERBS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'];
type Controller = { prototype: object; name: string };

function routesOf(controller: Controller) {
  const methods = controller.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(methods)
    .filter((name) => typeof methods[name] === 'function' && Reflect.hasMetadata(PATH_METADATA, methods[name] as object))
    .map((name) => {
      const handler = methods[name] as object;
      const path = `/${Reflect.getMetadata(PATH_METADATA, controller)}/${Reflect.getMetadata(PATH_METADATA, handler)}`;
      return { handler, name: `${VERBS[Reflect.getMetadata(METHOD_METADATA, handler)]} ${path.replace(/\/+/g, '/').replace(/\/$/, '')}` };
    });
}

/** Asks the guard as an employee with exactly this access. */
async function mayOpen(controller: Controller, handler: object, permissions: Partial<Record<StaffPage, StaffLevel>>): Promise<boolean> {
  const row = { name: 'Role', permissions, show_contact: true, open_test_app: true };
  const guard = new RolesGuard(new Reflector(), { manager: { query: async () => [row] } } as unknown as DataSource);
  const context = {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => ({ user: { id: 'e', role: 'employee' } }) }),
  } as unknown as ExecutionContext;
  return guard.canActivate(context).catch((err) => {
    if (err instanceof ForbiddenException) return false;
    throw err;
  });
}

const ALL = Object.fromEntries(Object.keys(NO_PERMISSIONS).map((page) => [page, 'manage'])) as Record<StaffPage, StaffLevel>;
const S = '/api/super-admin';
/** The only addresses an employee can ever open there, and what each one needs. */
const OPEN: Record<string, [StaffPage, 'view' | 'manage']> = {
  [`GET ${S}/metrics`]: ['subscriptions', 'view'],
  [`GET ${S}/trials`]: ['subscriptions', 'view'],
  [`GET ${S}/activity`]: ['activity', 'view'],
  [`GET ${S}/insights`]: ['insights', 'view'],
  [`GET ${S}/organizations`]: ['hospitals', 'view'],
  [`GET ${S}/organizations/:id`]: ['hospitals', 'view'],
  [`POST ${S}/organizations`]: ['hospitals', 'manage'],
  [`POST ${S}/organizations/:id/invitations/resend`]: ['hospitals', 'manage'],
  [`POST ${S}/organizations/:id/administrators`]: ['hospitals', 'manage'],
  [`POST ${S}/organizations/:id/pause`]: ['hospitals', 'manage'],
  [`POST ${S}/organizations/:id/resume`]: ['hospitals', 'manage'],
  [`GET ${S}/games`]: ['games', 'view'],
  [`POST ${S}/games/:moduleId/turn-off`]: ['games', 'manage'],
  [`POST ${S}/games/:moduleId/turn-on`]: ['games', 'manage'],
  [`GET ${S}/accounts`]: ['accounts', 'view'],
  [`POST ${S}/accounts/:id/password-reset`]: ['accounts', 'manage'],
  [`POST ${S}/accounts/:id/invitations/resend`]: ['accounts', 'manage'],
  [`POST ${S}/accounts/:id/sign-out`]: ['accounts', 'manage'],
  [`GET ${S}/patients`]: ['patients', 'view'],
  [`POST ${S}/patients/:patientId/follow-ups`]: ['patients', 'manage'],
  [`GET ${S}/announcements`]: ['announcements', 'view'],
  [`POST ${S}/announcements`]: ['announcements', 'manage'],
  [`PATCH ${S}/announcements/:id`]: ['announcements', 'manage'],
  [`PATCH ${S}/announcements/:id/toggle-active`]: ['announcements', 'manage'],
  [`DELETE ${S}/announcements/:id`]: ['announcements', 'manage'],
  [`GET ${S}/recipients-search`]: ['announcements', 'manage'],
};

const KANDELA: Controller[] = [
  SuperAdminController, SuperAdminAnnouncementsController, SuperAdminRecipientsController, TeamController,
];

describe('what an employee can open', () => {
  const routes = KANDELA.flatMap((controller) => routesOf(controller).map((route) => ({ controller, ...route })));

  it('covers every address in the list', () => {
    expect(Object.keys(OPEN).filter((name) => !routes.some((route) => route.name === name))).toEqual([]);
  });

  it.each(routes)('$name', async ({ controller, handler, name }) => {
    const need = OPEN[name];
    if (!need) {
      expect(await mayOpen(controller, handler, ALL)).toBe(false);
      return;
    }
    const [page, level] = need;
    expect(await mayOpen(controller, handler, { ...ALL, [page]: 'none' })).toBe(false);
    expect(await mayOpen(controller, handler, { [page]: 'view' })).toBe(level === 'view');
    expect(await mayOpen(controller, handler, { [page]: 'manage' })).toBe(true);
  });

  it('never includes hospital or doctor addresses', async () => {
    for (const controller of [AdminController, DoctorController, HospitalAdminController] as Controller[]) {
      for (const { handler, name } of routesOf(controller)) {
        expect(await mayOpen(controller, handler, ALL), name).toBe(false);
      }
    }
    const transfer = routesOf(DocIdController).find(({ name }) => name.endsWith('cross-organization-transfers'))!;
    expect(await mayOpen(DocIdController, transfer.handler, ALL)).toBe(false);
  });
});
