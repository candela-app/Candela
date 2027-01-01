import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { DocIdHistory } from '../entities/docid-history.entity';
import { DocIdRequest } from '../entities/docid-request.entity';
import { DoctorOrganizationInvitation } from '../entities/doctor-organization-invitation.entity';
import { DoctorOrganizationMembership } from '../entities/doctor-organization-membership.entity';
import { EmergencyAuditLog } from '../entities/emergency-audit-log.entity';
import { AdminOperation } from '../entities/admin-operation.entity';
import { PatientAssignmentHistory } from '../entities/patient-assignment-history.entity';
import { OrganizationAuditLog } from '../entities/organization-audit-log.entity';
import { EmergencyReassignmentObligation } from '../entities/emergency-reassignment-obligation.entity';
import { PlatformAuditLog } from '../entities/platform-audit-log.entity';
import { DoctorProfile } from '../entities/doctor-profile.entity';
import { PatientProfile } from '../entities/patient-profile.entity';
import { Prescription } from '../entities/prescription.entity';
import { PrescriptionRevision } from '../entities/prescription-revision.entity';
import { PasswordResetToken } from '../entities/password-reset-token.entity';
import { GoogleInvitationChallenge } from '../entities/google-invitation-challenge.entity';
import { RefreshToken } from '../entities/refresh-token.entity';
import { Organization } from '../entities/organization.entity';
import { User } from '../entities/user.entity';
import { FamiliarFace } from '../entities/familiar-face.entity';
import { GameSession } from '../entities/game-session.entity';
import { Announcement } from '../entities/announcement.entity';
import { UserAnnouncementRead } from '../entities/user-announcement-read.entity';
import { InitAuth1740000000000 } from '../migrations/1740000000000-InitAuth';
import { AddLevelsToPrescription1786860435953 } from '../migrations/1786860435953-AddLevelsToPrescription';
import { AddDocIdRequestsAndHistory1787000000001 } from '../migrations/1787000000001-AddDocIdRequestsAndHistory';
import { AddGoogleAuth1788000000000 } from '../migrations/1788000000000-AddGoogleAuth';
import { AddFamiliarFaces1789000000000 } from '../migrations/1789000000000-AddFamiliarFaces';
import { AddGameSessions1790000000000 } from '../migrations/1790000000000-AddGameSessions';
import { AddPasswordResetTokens1791000000000 } from '../migrations/1791000000000-AddPasswordResetTokens';
import { AddOrganizationsAndSuperAdmin1792000000000 } from '../migrations/1792000000000-AddOrganizationsAndSuperAdmin';
import { AddAnnouncements1793000000000 } from '../migrations/1793000000000-AddAnnouncements';
import { AddGameSessionDetail1794000000000 } from '../migrations/1794000000000-AddGameSessionDetail';
import { AddPrescriptionRevisions1795000000000 } from '../migrations/1795000000000-AddPrescriptionRevisions';
import { Phase1IdentityProfilesAndMemberships1796000000000 } from '../migrations/1796000000000-Phase1IdentityProfilesAndMemberships';
import { AddPatientOrganizationId1797000000000 } from '../migrations/1797000000000-AddPatientOrganizationId';
import { AddAccountActivationAndGoogleInviteChallenge1798000000000 } from '../migrations/1798000000000-AddAccountActivationAndGoogleInviteChallenge';
import { AddPatientTrialWindows1799000000000 } from '../migrations/1799000000000-AddPatientTrialWindows';
import { AddEmergencyAuditLogs1800000000000 } from '../migrations/1800000000000-AddEmergencyAuditLogs';
import { AddAdminOperations1801000000000 } from '../migrations/1801000000000-AddAdminOperations';
import { AddHistoricalAssignmentAuditAndEmergencyObligations1802000000000 } from '../migrations/1802000000000-AddHistoricalAssignmentAuditAndEmergencyObligations';
import { AssociateEmergencyObligationsWithMatchingAssignmentHistory1803000000000 } from '../migrations/1803000000000-AssociateEmergencyObligationsWithMatchingAssignmentHistory';
import { CorrectPatientAssignmentHistoryContract1804000000000 } from '../migrations/1804000000000-CorrectPatientAssignmentHistoryContract';
import { AddPlatformAuditLogs1805000000000 } from '../migrations/1805000000000-AddPlatformAuditLogs';
import { PreserveDocIdRequestHistory1806000000000 } from '../migrations/1806000000000-PreserveDocIdRequestHistory';
import { PreserveMembershipHistory1807000000000 } from '../migrations/1807000000000-PreserveMembershipHistory';
import { CompleteDocIdHistoryPreservation1808000000000 } from '../migrations/1808000000000-CompleteDocIdHistoryPreservation';
import { AddUserSessionVersion1809000000000 } from '../migrations/1809000000000-AddUserSessionVersion';
import { AddDeviceRecords1810000000000 } from '../migrations/1810000000000-AddDeviceRecords';
import { AddConsentAndRecordAccess1811000000000 } from '../migrations/1811000000000-AddConsentAndRecordAccess';
import { RecordAccessLog } from '../entities/record-access-log.entity';
import { AddPatientFollowUpAndHospitalPause1812000000000 } from '../migrations/1812000000000-AddPatientFollowUpAndHospitalPause';
import { PatientFollowUp } from '../entities/patient-follow-up.entity';
import { DisabledGame } from '../entities/disabled-game.entity';
import { AddDisabledGames1813000000000 } from '../migrations/1813000000000-AddDisabledGames';
import { AddGamesPerDay1814000000000 } from '../migrations/1814000000000-AddGamesPerDay';
import { AllowAdministratorsInHospitalLog1815000000000 } from '../migrations/1815000000000-AllowAdministratorsInHospitalLog';
import { AddPracticeReminders1816000000000 } from '../migrations/1816000000000-AddPracticeReminders';
import { AddEmployeesAndRoles1817000000000 } from '../migrations/1817000000000-AddEmployeesAndRoles';
import { Employee } from '../entities/employee.entity';
import { StaffRole } from '../entities/staff-role.entity';
import { UserConsent } from '../entities/user-consent.entity';
import { DEVICE_RECORD_ENTITIES } from '../entities/device-records.entity';

const REQUIRED_DATABASE = 'candela_concurrency_test';
const REQUIRED_USER = 'candela_test';
const ALLOWED_HOSTS = new Set(['postgres', 'localhost', '127.0.0.1', '::1']);

export async function createIntegrationTestDataSource(): Promise<DataSource> {
  const rawUrl = process.env.TEST_DATABASE_URL;
  if (!rawUrl) {
    throw new Error('TEST_DATABASE_URL is required to run PostgreSQL integration tests.');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('TEST_DATABASE_URL must be a valid PostgreSQL URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new Error('TEST_DATABASE_URL must use the postgres:// or postgresql:// scheme.');
  }
  if (decodeURIComponent(parsed.pathname.slice(1)) !== REQUIRED_DATABASE) {
    throw new Error(`Refusing to initialize database other than ${REQUIRED_DATABASE}.`);
  }
  if (decodeURIComponent(parsed.username) !== REQUIRED_USER) {
    throw new Error(`TEST_DATABASE_URL must connect as the dedicated ${REQUIRED_USER} role.`);
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error('TEST_DATABASE_URL host must be postgres, localhost, or loopback.');
  }

  // Register entities and migrations directly so importing this helper never
  // triggers AppDataSource's module-level DATABASE_URL parsing when unset in CI.
  const source = new DataSource({
    type: 'postgres',
    url: rawUrl,
    ssl: false,
    extra: {},
    synchronize: false,
    migrationsRun: false,
    migrationsTransactionMode: 'all',
    entities: [
      Organization,
      User,
      DoctorProfile,
      PatientProfile,
      Prescription,
      PrescriptionRevision,
      RefreshToken,
      PasswordResetToken,
      GoogleInvitationChallenge,
      DocIdRequest,
      DocIdHistory,
      FamiliarFace,
      GameSession,
      Announcement,
      UserAnnouncementRead,
      DoctorOrganizationMembership,
      DoctorOrganizationInvitation,
      EmergencyAuditLog,
      AdminOperation,
      PatientAssignmentHistory,
      OrganizationAuditLog,
      EmergencyReassignmentObligation,
      PlatformAuditLog,
      RecordAccessLog,
      UserConsent,
      PatientFollowUp,
      DisabledGame,
      Employee,
      StaffRole,
      ...DEVICE_RECORD_ENTITIES,
    ],
    migrations: [
      InitAuth1740000000000,
      AddLevelsToPrescription1786860435953,
      AddDocIdRequestsAndHistory1787000000001,
      AddGoogleAuth1788000000000,
      AddFamiliarFaces1789000000000,
      AddGameSessions1790000000000,
      AddPasswordResetTokens1791000000000,
      AddOrganizationsAndSuperAdmin1792000000000,
      AddAnnouncements1793000000000,
      AddGameSessionDetail1794000000000,
      AddPrescriptionRevisions1795000000000,
      Phase1IdentityProfilesAndMemberships1796000000000,
      AddPatientOrganizationId1797000000000,
      AddAccountActivationAndGoogleInviteChallenge1798000000000,
      AddPatientTrialWindows1799000000000,
      AddEmergencyAuditLogs1800000000000,
      AddAdminOperations1801000000000,
      AddHistoricalAssignmentAuditAndEmergencyObligations1802000000000,
      AssociateEmergencyObligationsWithMatchingAssignmentHistory1803000000000,
      CorrectPatientAssignmentHistoryContract1804000000000,
      AddPlatformAuditLogs1805000000000,
      PreserveDocIdRequestHistory1806000000000,
      PreserveMembershipHistory1807000000000,
      CompleteDocIdHistoryPreservation1808000000000,
      AddUserSessionVersion1809000000000,
      AddDeviceRecords1810000000000,
      AddConsentAndRecordAccess1811000000000,
      AddPatientFollowUpAndHospitalPause1812000000000,
      AddDisabledGames1813000000000,
      AddGamesPerDay1814000000000,
      AllowAdministratorsInHospitalLog1815000000000,
      AddPracticeReminders1816000000000,
      AddEmployeesAndRoles1817000000000,
    ],
  });
  try {
    await source.initialize();
    const [identity] = await source.query(
      'SELECT current_database() AS db_name, current_user AS db_role, current_setting($1) AS pg_version',
      ['server_version'],
    );
    if (identity?.db_name !== REQUIRED_DATABASE || identity?.db_role !== REQUIRED_USER) {
      throw new Error('Connected PostgreSQL identity does not match the dedicated integration-test database and role.');
    }
    console.info(`PostgreSQL integration target verified: ${identity.db_name}, ${identity.pg_version}`);
    await source.runMigrations({ transaction: 'all' });
    return source;
  } catch (error) {
    try {
      if (source.isInitialized) await source.destroy();
      else await source.driver.disconnect();
    } catch {
      // Preserve the connection/migration error; still attempt pool cleanup.
    }
    throw error;
  }
}
