# Deployment & Environment Configuration Guide

Architecture: [ARCHITECTURE.md](./ARCHITECTURE.md). Auth: [AUTH_AND_ROLES_FLOW.md](./AUTH_AND_ROLES_FLOW.md).

---

## 1. Deployment topology

```mermaid
flowchart LR
  Site[Website on Vercel]
  Vercel[Application on Vercel]
  Render[NestJS on Render]
  Supabase[(PostgreSQL + Storage on Supabase)]
  Brevo[Brevo SMTP]

  Site -->|Sign in links| Vercel
  Site -->|Contact form| Render
  Vercel -->|HTTPS credentials| Render
  Render --> Supabase
  Render -->|MailService SMTP, port 2525| Brevo
```

---

## 2. Environment variables

Use placeholders only in git. Real secrets belong in local `.env` (gitignored) or the host dashboard.

### Backend (`apps/candela-backend/.env`)

| Variable | Required | Description |
|---|---|---|
| `PORT` | Optional | Nest listen port (example `3001`) |
| `NODE_ENV` | Yes | `development` / `production` |
| `DATABASE_URL` | Yes | Postgres session pooler (runtime) |
| `DATABASE_URL_DIRECT` | Yes | Preferred for migrations (often same pooler) |
| `JWT_ACCESS_SECRET` | Yes | Access JWT signing secret |
| `JWT_REFRESH_SECRET` | Recommended | Refresh-related secret where used |
| `FRONTEND_URL` | Yes | Application address (not the website), for CORS and email links |
| `MAIL_LINK_BASE_URL` | No | Application address for email links, when it differs from `FRONTEND_URL`. Useful on a developer machine, where `localhost` links do not open on other devices |
| `ADMIN_1_EMAIL` / `ADMIN_1_PASSWORD` / `ADMIN_1_NAME` | Seed | First admin; `ADMIN_2_*` optional |
| `ORG_ADMIN_PASSWORD` | No | Creates the Test Hospital admin if missing. Existing password changes only with `ADMIN_SEED_OVERWRITE=true` |
| `ADMIN_SEED_OVERWRITE` | No | `true` only when rotating seeded passwords |
| `MAIL_TRANSPORT` | No | `log` (default in code if unset for skip) or `smtp`. `sendgrid` not wired |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | If smtp | Brevo: `smtp-relay.brevo.com`, `2525`, the SMTP login and an SMTP key |
| `SMTP_SECURE` | No | `false` for Brevo on 2525; `true` for port 465 |
| `MAIL_FROM` | No | Sender people see. Must be verified in Brevo. Set it: the default, `SMTP_USER`, is only a login |
| `CONTACT_INBOX_EMAIL` | No | Inbox that receives messages from the Contact us page. `MAIL_FROM` is used when it is not set |
| `DOC_ID_REQUEST_TTL_HOURS` | No | Default 48 |
| `PASSWORD_RESET_TTL_HOURS` | No | Default 1 |
| `PATIENT_INVITATION_TTL_HOURS` | No | Default 72. Used for patient and doctor invitations |
| `ORG_INVITE_TTL_HOURS` | No | Default 72 |
| `GOOGLE_INVITATION_ACCEPT_TTL_MINUTES` | No | Default 15 |
| `GOOGLE_CLIENT_ID_WEB` | Google | Web OAuth client ID |
| `GOOGLE_CLIENT_ID_ANDROID` | Google | Android OAuth client ID |
| `SUPABASE_URL` | Storage | Project URL |
| `SUPABASE_SECRET_KEY` | Storage | Server-only secret |
| `SUPABASE_STORAGE_BUCKET` | Familiar Faces | Default `familiar-faces` |
| `SUPABASE_PROFILE_PHOTOS_BUCKET` | Profiles | Default `profile-photos` |

### Super Admin emergency access

Sensitive Super Admin HTTP requests must include header **`X-Emergency-Reason`** (non-empty; validated server-side). Rows are written to `emergency_audit_logs` (migration `AddEmergencyAuditLogs1800000000000`). That migration is required in each environment before relying on audited routes.

### Application (`apps/candela-app`)

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Yes | Backend public URL |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google | Same as web Google client ID |
| `NEXT_PUBLIC_WEBSITE_URL` | Yes on Vercel | Website address. Old links to `/blog`, `/contact`, `/privacy` and `/terms` are sent there. Default `http://localhost:3002` |

### Website (`apps/candela-web`)

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | Yes on Vercel | Application address for sign-in and sign-up links. Default `http://localhost:3000` |
| `BACKEND_URL` | Yes on Vercel | Backend public URL, for the contact form. Default `http://localhost:3001` |

A production deploy on Vercel stops with a clear message when a variable marked "Yes on Vercel" for the website address, application address or website backend is missing. The version already live stays up.

### Mobile (`apps/candela-mobile`)

| Variable | Required | Description |
|---|---|---|
| `EXPO_PUBLIC_API_URL` | Recommended | Backend URL; otherwise platform defaults / production URL in release builds |

---

## 3. Email delivery status

**Email delivery status: working through Brevo, locally and on Render. A sending domain is still pending.**

On 2026-12-24 a password reset from Render, and a password reset and a doctor organisation invitation from a local backend, were logged as delivered by Brevo.

### What the application implements

- `MailService` supports `MAIL_TRANSPORT=log` (no send; returns `false`) and `MAIL_TRANSPORT=smtp` (nodemailer).
- `MAIL_TRANSPORT=sendgrid` is explicitly **not wired** (throws).
- Flows that call mail: patient invitations, doctor org invitations, DocID confirm/reject, password reset, emergency hospital-admin notices, related notifications.

### Setup

1. In Brevo, verify the sender address and create an SMTP key.
2. Set `MAIL_TRANSPORT=smtp`, `SMTP_*` and `MAIL_FROM` in local `.env` and on Render.
3. Leave Brevo's IP blocking for SMTP keys off, unless Render's outbound addresses are on its allowed list.

Keep port `2525`: Render's free plan blocks 25, 465 and 587, so Gmail SMTP cannot send from there. Brevo's free plan allows 300 emails a day.

### Limits

- Without a domain, Brevo rewrites the sender to a `brevosend.com` address and messages may land in spam.
- Patient invitation, DocID confirmation and emergency notice emails have not been tested live. Neither has accepting an invitation from its emailed link.
- With `MAIL_TRANSPORT=smtp`, local development sends real email. Use `log` to skip sending (links may be printed for debugging; tokens must not be logged in production paths).

### When a domain is ready

Authenticate it in Brevo (DKIM and DMARC), change `MAIL_FROM` to an address on it, then check each email end to end. Keep treating `emailSent: false` and resend as normal recovery paths.

---

## 4. Database migrations

Pending migrations run on Nest process start (`main.ts` → `runPendingMigrations`).

Manual:

```bash
npm run migration:run -w @candela/backend
```

Relevant recent migrations include identity/memberships, patient organisation ownership, account activation / Google invite challenges, trial windows, and `emergency_audit_logs`.

Do not invent ownership for self-signup patients with `organization_id` null.

---

## 5. Supabase Storage

| Bucket env | Purpose | Required setup |
|---|---|---|
| `SUPABASE_STORAGE_BUCKET` | Familiar Faces photos | Private bucket |
| `SUPABASE_PROFILE_PHOTOS_BUCKET` | Patient/doctor photos, org logos | Private bucket |

Paths: `patients/`, `doctors/`, `organizations/` under the profile bucket. Clients receive signed URLs; they cannot set storage paths via profile PATCH.

**Live private-bucket upload/signed-URL QA:** treat as pending unless verified in the target environment.

---

## 6. Google OAuth

Configure Web and Android OAuth client IDs in Google Cloud Console and mirror them in backend/frontend env. Option C invitation acceptance requires live testing with a doctor-created invitee email.

**Live Google invite path QA:** pending unless verified.

---

## 7. Production notes

### Cookies across domains

`sameSite=none`, `secure=true`, `credentials: 'include'`, CORS allow-credentials with explicit origin.

### Admin seed

```bash
npm run seed:admins -w @candela/backend
```

---

### Demo hospital

Adds a made-up hospital, Demo Eye Hospital. Its administrator, two doctors and one patient can sign in (`demo.admin`, `demo.doctor`, `demo.doctor2` and `demo.patient`, all `@example.com`), and 14 more patients fill the lists and graphs. Set `DEMO_PASSWORD` in your terminal, never in a file. For a database that is not on your computer, also set `DEMO_ALLOW_REMOTE=yes`.

```bash
npm run seed:demo -w @candela/backend
npm run seed:demo -w @candela/backend -- --remove
```

On the live database, the demo people are counted in the Super Admin reports and graphs until they are removed. The ended doctor memberships and the activity log of the demo hospital are kept, like for any deleted doctor.

## 8. Outstanding external / environment QA

| Item | Status in docs |
|---|---|
| Email provider (Brevo) | Working |
| Email sending domain | **Pending** |
| Password reset and doctor invitation delivery | Verified 2026-12-24 |
| Patient invitation / DocID email delivery | **Pending** |
| Google OAuth Option C live path | **Pending** |
| Supabase profile-photos private bucket live upload | **Pending** |
| Mobile deep links for org / patient invitations | **Pending device QA** |
| Multi-connection Postgres trial concurrency | **Pending** (unit semantics covered in tests) |
| Web production build verification | Run by CI on every pull request |
| Emergency audit migration in each env | Apply / verify per environment |

Automated backend and shared unit tests, and TypeScript checks, are separate from the items above.

---

## 9. GitHub Actions & Slack

Pull requests into `develop` or `main` run the checks. Production deploys on push to `main`, and the test app on push to `develop` (`.github/workflows/deploy.yml`).

| Secret | Purpose |
|---|---|
| `SLACK_WEBHOOK_URL_WEB` | Web/backend deploy notifications |
| `SLACK_WEBHOOK_URL_MOBILE` | EAS Android APK notifications |
| `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | Vercel deploy |
| `RENDER_DEPLOY_HOOK_URL` | Render deploy hook |
| `EXPO_TOKEN` (+ backups) | EAS APK |
| `VERCEL_TEST_PROJECT_ID`, `RENDER_TEST_DEPLOY_HOOK_URL` | Test app, see section 10. Nothing is deployed to the test app until both are set |

Never commit webhook URLs or tokens.

---

## 10. Test app

A second copy of Kandela with its own database, for trying changes before they go live. It never holds real people's data. It uses free plans only.

| Part | Live | Test |
|---|---|---|
| Branch | `main` | `develop` |
| Database and photos | Current Supabase project | New project `kandela-test` |
| Backend | Current Render service | Second free service in the **same** workspace |
| Application | Current Vercel project | New project `kandela-test` |

Limits of the free plans: both Render services share 750 running hours a month and sleep after 15 minutes without use, so the first page can take about a minute. Supabase allows two active free projects, and pauses one that is not used for about a week. Vercel's Hobby plan is for non-commercial use only.

### Set it up once

1. **Supabase:** create the project `kandela-test`, in the same region as the live one. In Storage, create two private buckets, `familiar-faces` and `profile-photos`.
2. **Render:** in the same workspace, create a free web service from this repository. Copy the root folder, build command and start command from the live service. Set the branch to `develop`, and turn **Auto-Deploy off**, because GitHub starts each deploy after the checks pass.
3. **Vercel:** create the project `kandela-test` from this repository, with the same root folder as the application. Turn off automatic Git deploys, for the same reason.
4. **Environment variables:** type the values into the Render and Vercel dashboards yourself. Never put them in the repository, a message or a screenshot.

   | Where | Variables | Value |
   |---|---|---|
   | Render | `DATABASE_URL`, `DATABASE_URL_DIRECT`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | From `kandela-test`. **Check twice:** with the live values, tests would change real data |
   | Render | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | New random values, never the live ones. Otherwise a session from one app could work in the other |
   | Render | `ADMIN_1_EMAIL`, `ADMIN_1_PASSWORD`, `ADMIN_1_NAME` | Your own email address and a new password |
   | Render | `FRONTEND_URL` | Address of the Vercel test project |
   | Render | `MAIL_*`, `SMTP_*`, `GOOGLE_CLIENT_ID_*`, bucket names, `NODE_ENV` | Same as live |
   | Vercel | `NEXT_PUBLIC_API_URL`, and `BACKEND_URL` if the live project has it | Address of the Render test service |
   | Vercel | `NEXT_PUBLIC_WEBSITE_URL`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Same as live |

5. **GitHub:** under Settings → Secrets and variables → Actions, add `RENDER_TEST_DEPLOY_HOOK_URL` (Render → Settings → Deploy Hook) and `VERCEL_TEST_PROJECT_ID` (Vercel → Settings → Project ID).
6. **Google sign-in:** add the address of the test app to the authorised origins of the web client.

The tables and your Super Admin account are created when the test backend starts for the first time.

**Email:** the test app sends real email and shares Brevo's 300 a day. Until it can limit who gets email, only type addresses that are yours.
