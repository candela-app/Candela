# Candela

Precision visual and cognitive therapy across web and mobile, with a shared NestJS backend.

## Monorepo

| Path | Role |
|---|---|
| `apps/candela-web` | Next.js public website: home, blog, contact, privacy, terms |
| `apps/candela-app` | Next.js application: sign-in, dashboards, games |
| `apps/candela-backend` | Authoritative API (auth, ownership, sessions, invitations, audit) |
| `apps/candela-mobile` | Expo / React Native app |
| `apps/candela-tv` | TV client (future) |
| `packages/shared` | Catalog, scoring, profile/trial contracts |

Game walkthroughs live next to modules under `apps/candela-app/src/components/*/WALKTHROUGH.md`. Backend walkthrough: [`apps/candela-backend/WALKTHROUGH.md`](apps/candela-backend/WALKTHROUGH.md). Mobile: [`apps/candela-mobile/README.md`](apps/candela-mobile/README.md).

## Documentation

| Doc | Use |
|---|---|
| [`docs/README.md`](docs/README.md) | Documentation index |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | System architecture, relationships, diagrams |
| [`docs/AUTH_AND_ROLES_FLOW.md`](docs/AUTH_AND_ROLES_FLOW.md) | Roles, login, invitations, Option C, scoping |
| [`docs/ADMIN_GUIDE.md`](docs/ADMIN_GUIDE.md) | Hospital admin panel: doctors, suspend or end, transfers |
| [`docs/DEPLOYMENT_AND_ENV.md`](docs/DEPLOYMENT_AND_ENV.md) | Env vars, migrations, email/OAuth/Supabase status |
| [`docs/CANDELA_ARCHITECTURE_CHANGE_LOG.md`](docs/CANDELA_ARCHITECTURE_CHANGE_LOG.md) | Chronological architecture decisions (Entries 002–008) |
| [`docs/GRAPHS_AND_INSIGHTS.md`](docs/GRAPHS_AND_INSIGHTS.md) | Graphs, Insights and Analytics |
| [`docs/UI_GUIDE.md`](docs/UI_GUIDE.md) | Colours, words, menus and shared parts |
| [`docs/SESSION_METRICS_AND_ANALYTICS.md`](docs/SESSION_METRICS_AND_ANALYTICS.md) | Scoring and analytics |

## Local development (typical)

```bash
# From repo root — install once
npm install

# Backend (migrations run on start)
npm run dev -w @candela/backend

# Application (sign-in, dashboards, games)
npm run dev -w @candela/app

# Public website
npm run dev -w @candela/web

# Mobile — see apps/candela-mobile/README.md
```

The application runs on http://localhost:3000, the backend on http://localhost:3001 and the website on http://localhost:3002.

Copy `apps/candela-backend/.env.example` to `.env` and set secrets locally. Never commit real credentials.

## Checks

```bash
npm test                                  # shared package
npm run test --workspace=@candela/backend # backend unit tests
```

GitHub runs these, all builds and the PostgreSQL integration tests on every pull request into `develop` or `main`. Merging to `main` deploys. See [`.github/workflows/README.md`](.github/workflows/README.md).

## External setup (not claimed complete)

- **Email:** sent through Brevo SMTP, locally and on Render. A sending domain is still **pending**, so messages may land in spam — see Deployment doc.
- **Google OAuth** client IDs and live Option C invitee testing.
- **Supabase** private storage buckets (`profile-photos`, `familiar-faces`).
- **PostgreSQL** via `DATABASE_URL` / `DATABASE_URL_DIRECT`.

## Implementation status

Identity profiles, memberships, patient ownership, invitations (password + Google Option C), doctor org invitations, seven-day trial on first login, Super Admin emergency audit, and related hardening are implemented in code (change log Entries 002–004). Documentation consolidation: Entry 005.

Entry 006 adds the hospital admin panel, suspend / end / invite back for doctors, sessions that close on sign-out and password change, a login limit, retained history, and live email. Still to build: bulk reassignment, activity history for hospital admins, and paid plans.
