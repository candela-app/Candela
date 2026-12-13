import 'reflect-metadata';
import { DataSource } from 'typeorm';
import type { DataSourceOptions } from 'typeorm';
import { AppDataSource } from '../data-source';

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

  // AppDataSource supplies the repo's established entity and migration registry.
  // Its configured URL is always replaced before this DataSource can connect.
  const source = new DataSource({
    ...AppDataSource.options,
    url: rawUrl,
    ssl: false,
    extra: {},
    synchronize: false,
    migrationsRun: false,
    migrationsTransactionMode: 'all',
  } as DataSourceOptions);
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
