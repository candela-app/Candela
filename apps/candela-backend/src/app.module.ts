import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { ContactModule } from './contact/contact.module';
import { ConsentsModule } from './consents/consents.module';
import { DeviceRecordsModule } from './device-records/device-records.module';
import { DocIdModule } from './docid/docid.module';
import { ErrorsModule } from './errors/errors.module';
import { FamiliarFacesModule } from './familiar-faces/familiar-faces.module';
import { GameSessionsModule } from './game-sessions/game-sessions.module';
import { OperationsModule } from './operations/operations.module';
import { HospitalAdminModule } from './hospital-admin/hospital-admin.module';
import { HistoricalRecordsModule } from './entities/historical-records.module';
import { MembershipsModule } from './memberships/memberships.module';
import { ProfilesModule } from './profiles/profiles.module';
import { RemindersModule } from './reminders/reminders.module';
import { RecordAccessModule } from './record-access/record-access.module';
import { SuperAdminModule } from './super-admin/super-admin.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { BACKEND_ENV_PATH, loadBackendEnv } from './common/load-env';
import { postgresConnectionUrl } from './common/postgres-url';

loadBackendEnv();

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: BACKEND_ENV_PATH,
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        url: postgresConnectionUrl(config.getOrThrow<string>('DATABASE_URL')),
        autoLoadEntities: true,
        synchronize: false,
        ssl: { rejectUnauthorized: false },
        extra: { ssl: { rejectUnauthorized: false } },
      }),
    }),
    AuthModule,
    ContactModule,
    ProfilesModule,
    MembershipsModule,
    SuperAdminModule,
    HospitalAdminModule,
    AnnouncementsModule,
    DocIdModule,
    FamiliarFacesModule,
    GameSessionsModule,
    DeviceRecordsModule,
    OperationsModule,
    HistoricalRecordsModule,
    ConsentsModule,
    RecordAccessModule,
    RemindersModule,
    ErrorsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
