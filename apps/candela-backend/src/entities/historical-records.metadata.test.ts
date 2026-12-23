import { describe, expect, it } from 'vitest';
import { getMetadataArgsStorage } from 'typeorm';
import { DoctorOrganizationMembership } from './doctor-organization-membership.entity';
import { EmergencyReassignmentObligation } from './emergency-reassignment-obligation.entity';
import { OrganizationAuditLog } from './organization-audit-log.entity';
import { PatientAssignmentHistory } from './patient-assignment-history.entity';
import { PlatformAuditLog } from './platform-audit-log.entity';

describe('historical record entity metadata', () => {
  it('keeps membership identities as non-null UUIDs without foreign keys', () => {
    const metadata = getMetadataArgsStorage();
    for (const property of ['doctor', 'organization']) {
      const column = metadata.columns.find((item) => item.target === DoctorOrganizationMembership && item.propertyName === `${property}Id`);
      expect(column?.options.type).toBe('uuid');
      expect(column?.options.nullable).not.toBe(true);
      const relation = metadata.relations.find((item) => item.target === DoctorOrganizationMembership && item.propertyName === property);
      expect(relation?.options).toMatchObject({ createForeignKeyConstraints: false });
      expect(relation?.options.onDelete).toBeUndefined();
    }
  });

  it('registers UUID scalar history fields, nullable doctor IDs, unique operation/patient keys, and checks', () => {
    const metadata = getMetadataArgsStorage();
    const columns = metadata.columns.filter((column) => column.target === PatientAssignmentHistory);
    expect(metadata.tables.some((table) => table.target === PatientAssignmentHistory && table.name === 'patient_assignment_history')).toBe(true);
    expect(columns.find((column) => column.propertyName === 'previousDoctorId')?.options).toMatchObject({ type: 'uuid', nullable: true });
    expect(columns.find((column) => column.propertyName === 'newDoctorId')?.options).toMatchObject({ type: 'uuid', nullable: true });
    expect(columns.find((column) => column.propertyName === 'operationId')?.options).toMatchObject({ type: 'uuid', nullable: true });
    expect(columns.find((column) => column.propertyName === 'organizationId')?.options).toMatchObject({ type: 'uuid', nullable: true });
    expect(columns.find((column) => column.propertyName === 'previousOrganizationId')?.options).toMatchObject({ type: 'uuid', nullable: true });
    expect(columns.find((column) => column.propertyName === 'newOrganizationId')?.options).toMatchObject({ type: 'uuid', nullable: true });
    expect(metadata.indices.some((index) => index.target === PatientAssignmentHistory && index.name === 'uq_patient_assignment_history_operation_patient' && index.unique)).toBe(true);
    expect(metadata.indices.some((index) => index.target === PatientAssignmentHistory && index.name === 'uq_patient_assignment_history_id_patient_org' && index.unique)).toBe(true);
    expect(metadata.checks.some((check) => check.target === PatientAssignmentHistory && check.name === 'chk_patient_assignment_history_reason')).toBe(true);
    expect(metadata.checks.find((check) => check.target === PatientAssignmentHistory && check.name === 'chk_patient_assignment_history_operation_type')?.expression)
      .toContain('bulk_unassignment');
  });

  it('registers a constrained audit vocabulary and narrow nullable JSON metadata', () => {
    const metadata = getMetadataArgsStorage();
    const columns = metadata.columns.filter((column) => column.target === OrganizationAuditLog);
    expect(metadata.tables.some((table) => table.target === OrganizationAuditLog && table.name === 'organization_audit_logs')).toBe(true);
    expect(columns.find((column) => column.propertyName === 'targetEntityId')?.options).toMatchObject({ type: 'uuid', nullable: true });
    expect(columns.find((column) => column.propertyName === 'operationId')?.options).toMatchObject({ type: 'uuid', nullable: true });
    expect(columns.find((column) => column.propertyName === 'metadata')?.options).toMatchObject({ type: 'jsonb', nullable: true });
    expect(metadata.checks.some((check) => check.target === OrganizationAuditLog && check.name === 'chk_organization_audit_action')).toBe(true);
    expect(metadata.checks.some((check) => check.target === OrganizationAuditLog && check.name === 'chk_organization_audit_metadata')).toBe(true);
  });

  it('registers mutable emergency obligations with operation/patient and completion-history uniqueness', () => {
    const metadata = getMetadataArgsStorage();
    const columns = metadata.columns.filter((column) => column.target === EmergencyReassignmentObligation);
    expect(metadata.tables.some((table) => table.target === EmergencyReassignmentObligation && table.name === 'emergency_reassignment_obligations')).toBe(true);
    expect(columns.find((column) => column.propertyName === 'status')?.options).toMatchObject({ default: 'outstanding' });
    expect(columns.find((column) => column.propertyName === 'completedAt')?.options).toMatchObject({ nullable: true });
    expect(metadata.indices.some((index) => index.target === EmergencyReassignmentObligation && index.name === 'uq_emergency_reassignment_obligation_operation_patient' && index.unique)).toBe(true);
    expect(metadata.checks.some((check) => check.target === EmergencyReassignmentObligation && check.name === 'chk_emergency_reassignment_obligation_completion')).toBe(true);
    expect(metadata.relations.some((relation) => relation.target === EmergencyReassignmentObligation && relation.propertyName === 'reassignmentHistory')).toBe(true);
  });

  it('registers a constrained, organization-optional platform audit event', () => {
    const metadata = getMetadataArgsStorage();
    const columns = metadata.columns.filter((column) => column.target === PlatformAuditLog);
    expect(metadata.tables.some((table) => table.target === PlatformAuditLog && table.name === 'platform_audit_logs')).toBe(true);
    expect(columns.find((column) => column.propertyName === 'actorId')?.options).toMatchObject({ type: 'uuid' });
    expect(columns.find((column) => column.propertyName === 'targetEntityId')?.options).toMatchObject({ type: 'uuid' });
    expect(columns.find((column) => column.propertyName === 'organizationId')?.options).toMatchObject({ type: 'uuid', nullable: true });
    expect(columns.find((column) => column.propertyName === 'metadata')?.options).toMatchObject({ type: 'jsonb', nullable: true });
    expect(metadata.checks.some((check) => check.target === PlatformAuditLog && check.name === 'chk_platform_audit_action')).toBe(true);
    expect(metadata.checks.some((check) => check.target === PlatformAuditLog && check.name === 'chk_platform_audit_metadata')).toBe(true);
  });
});
