import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AuthService } from './auth.service';
import type { User } from '../entities/user.entity';

describe('AuthService.deleteDoctor', () => {
  it('does not allow a Hospital Admin to delete a global doctor account', async () => {
    const service = Object.create(AuthService.prototype) as AuthService;
    const actor = { id: 'admin-1', role: 'admin', organizationId: 'org-a' } as User;
    await expect(service.deleteDoctor(actor, 'doctor-1')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
