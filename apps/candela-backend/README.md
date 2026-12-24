# candela-backend

Shared NestJS API for website, mobile, and TV.

Architecture, roles, data model, and HTTP endpoints: **[WALKTHROUGH.md](./WALKTHROUGH.md)**.

## Local run

From repo root (after `npm install`):

```bash
npm run dev:backend
```

Or from this folder:

```bash
npm run start:dev
```

Listens on `PORT` (default **3001**). Website (`candela-app`) rewrites `/api/*` here.

## First-time database

1. Copy `.env.example` → `.env` and fill Supabase URLs + JWT secrets.
2. Apply schema (uses `DATABASE_URL_DIRECT`):

```bash
npm run migration:run
```

3. Set `ADMIN_1_EMAIL` / `ADMIN_1_PASSWORD` (and optional `ADMIN_2_*`) in `.env`, then seed:

```bash
npm run seed:admins
```

Startup also seeds from those env vars if the accounts are missing. Confirm with `GET http://localhost:3001/api/health` → `database: connected`. Pending TypeORM migrations run on every process start.

## Scripts

| Script | What it does |
|--------|----------------|
| `npm run start:dev` / `dev` | Watch mode with `ts-node-dev` (`tsx` skips DTO validation, so do not switch back) |
| `npm run build` | Compile to `dist/` |
| `npm start` | `node dist/main.js` (Render) |
| `npm run migration:run` | Run pending TypeORM migrations |
| `npm run seed:admins` | Idempotent insert of seeded admins |
| `npm test` | Unit tests, no database needed |
| `npm run test:integration` | PostgreSQL tests, see below |

## Environment

See `.env.example`. Do not commit `.env`.

| Name | Required | Purpose |
|------|----------|---------|
| `PORT` | no | Default `3001` |
| `FRONTEND_URL` | yes (CORS) | Website origin, e.g. `http://localhost:3000` |
| `DATABASE_URL` | yes | Supabase **session pooler** (app runtime) |
| `DATABASE_URL_DIRECT` | yes | Supabase **session pooler** (migrations; use the `db.*` direct host only if your network has IPv6) |
| `JWT_ACCESS_SECRET` | yes | Signs access JWTs |
| `JWT_REFRESH_SECRET` | unused | Reserved; refresh tokens are opaque hashes today |
| `ADMIN_1_EMAIL` / `ADMIN_1_PASSWORD` / `ADMIN_1_NAME` | seed | First admin; extra admins use `ADMIN_2_*` … `ADMIN_9_*` |
| `ORG_ADMIN_PASSWORD` | no | Creates the Test Hospital admin if missing; an existing password changes only with `ADMIN_SEED_OVERWRITE=true` |
| `ADMIN_SEED_OVERWRITE` | no | `true` updates passwords for emails that already exist; leave `false` after rotating |
| `MAIL_TRANSPORT` | no | `smtp` to send, `log` to print confirm links locally |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` / `MAIL_FROM` | for smtp | Brevo on port `2525`; Render's free plan blocks 25, 465 and 587. Real values only in local `.env` / Render |
| `SUPABASE_URL` | Familiar Faces | Project URL |
| `SUPABASE_SECRET_KEY` | Familiar Faces | Server-only secret key — never put this on the website |
| `SUPABASE_STORAGE_BUCKET` | no | Default `familiar-faces` |

With `MAIL_TRANSPORT=smtp`, a local backend sends real email. Use `log` when testing with addresses that are not yours.

## Login limit

Failed logins are counted over 15 minutes: 10 per account and address, 50 per account, 200 per address. After that, login returns 429 with `Retry-After`. Counters live in memory, so they reset on restart and are not shared between instances.

DocID attach/change/transfer: [docs/DOCID_AND_MAIL.md](../../docs/DOCID_AND_MAIL.md).

Production deploy (Render) is documented in [`.github/workflows/README.md`](../../.github/workflows/README.md).

## PostgreSQL concurrency integration tests

The unit suite does not need a database. PostgreSQL transaction tests run separately:

```bash
npm run test:integration --workspace=@candela/backend
```

They require `TEST_DATABASE_URL` for a disposable PostgreSQL database named `candela_concurrency_test`, connecting as the dedicated `candela_test` role. The test setup rejects other database names, roles, and non-local/CI hosts before connecting, applies the repository's TypeORM migrations, and closes its pool afterward. Never point this variable at development, staging, or production.

One scenario races DocID settlement against an administrative-style transaction that uses the shared locking protocol. It verifies stale-settlement protection; it does not exercise or imply a Hospital Admin reassignment endpoint, which the application does not currently provide.

For local PostgreSQL, create an isolated role and database, then set the URL only in your shell. Replace the password placeholder with a local-only value:

```bash
psql -U postgres -d postgres -c "CREATE ROLE candela_test LOGIN PASSWORD 'replace-with-local-test-password'"
createdb -U postgres -O candela_test candela_concurrency_test
TEST_DATABASE_URL='postgresql://candela_test:replace-with-local-test-password@127.0.0.1:5432/candela_concurrency_test' npm run test:integration --workspace=@candela/backend
```

On PowerShell, set `$env:TEST_DATABASE_URL` to the same local URL before running the npm command. The integration suite fails clearly when the variable is absent. GitHub Actions runs it on every pull request into `develop` or `main`, against a per-job `postgres:16.6-alpine` service with CI-only credentials; the service is discarded when the job ends.
