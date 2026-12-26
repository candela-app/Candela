# Production Build and Deploy

Workflow: [`deploy.yml`](./deploy.yml) — display name **Production Build and Deploy**

One pipeline for checks and deploys. Pull requests run the checks; only `main` deploys.

| Event | What runs |
|-------|-----------|
| Pull request → `develop` or `main` | CI Build only. Never deploys, no Slack message |
| Push / merge → `main` | CI Build → Deploy Application + Deploy Website (both Vercel) + Deploy Render, in parallel. Each runs only when its files changed |
| Push / merge → `main` (mobile paths only) | Also: EAS Android APK build |
| Actions → **EAS Android APK** (Run workflow) | EAS Android APK only — use this when a website-only merge skipped the APK |
| Actions → **Production Build and Deploy** (Run workflow) on a branch | CI Build only |
| Actions → **Production Build and Deploy** (Run workflow) on `main` | CI Build, all deploys, and the APK unless `force_eas` is unticked |
| Every 10 minutes | [`backend-keepalive.yml`](./backend-keepalive.yml) pings `/api/health` so the free Render instance stays awake |

If CI fails, deploys and mobile APK build are skipped.

**CI Build** runs the shared tests, builds shared, the application, the website and the backend, then runs the backend unit tests and the PostgreSQL integration tests (against a temporary `postgres:16.6-alpine` container). It needs no secrets.

To stop a pull request being merged while checks fail, require **CI Build** in GitHub → Settings → Branches.

**Mobile channel:** APK build runs only when `apps/candela-mobile/**` or `packages/shared/**` change in **this push** (commit range `before…after`, not develop vs main).

Deploy credentials come from **GitHub → Settings → Secrets and variables → Actions** (nothing sensitive in the repo).

### Secrets

| Name | Used by | How to get it |
|------|---------|----------------|
| `VERCEL_TOKEN` | Both Vercel deploys | [Vercel Account Tokens](https://vercel.com/account/tokens) → Create |
| `VERCEL_ORG_ID` | Both Vercel deploys | Vercel project → Settings → General → Org / Team ID |
| `VERCEL_PROJECT_ID` | Deploy Application | Application project → Settings → General → Project ID |
| `VERCEL_WEBSITE_PROJECT_ID` | Deploy Website | Website project → Settings → General → Project ID. Until it is set, the website deploy is skipped with a warning |
| `RENDER_DEPLOY_HOOK_URL` | Deploy Render | Render service → Settings → Deploy Hook → copy URL |
| `SLACK_WEBHOOK_URL_WEB` | Slack `#web-app` | Incoming Webhook for web deploy notifications |
| `SLACK_WEBHOOK_URL_MOBILE` | Slack `#mobile-app` | Incoming Webhook for EAS APK build notifications |
| `EXPO_TOKEN` | EAS Build — candelaapp (tried first) | Team token: [candelaapp access tokens](https://expo.dev/accounts/candelaapp/settings/access-tokens) |
| `EXPO_TOKEN_BACKUP1` | EAS Build — satvik-27s-team (if candelaapp Free quota is exhausted) | [satvik-27s-team access tokens](https://expo.dev/accounts/satvik-27s-team/settings/access-tokens) |
| `EXPO_TOKEN_BACKUP2` | EAS Build — srisais-team (if the first two are exhausted) | [srisais-team access tokens](https://expo.dev/accounts/srisais-team/settings/access-tokens) |

### Variables (optional, non-sensitive)

Use **Actions → Variables** for public config later (e.g. `NEXT_PUBLIC_API_URL`). Reference as `${{ vars.NAME }}`. None required yet.

### Runtime env (on the platforms, not in Actions)

| Platform | Env |
|----------|-----|
| Render | `DATABASE_URL`, `DATABASE_URL_DIRECT`, `NODE_ENV=production`, `FRONTEND_URL`, `JWT_ACCESS_SECRET`, `ADMIN_1_*` (and `ADMIN_2_*` if needed). Set `ADMIN_SEED_OVERWRITE=true` only while rotating passwords. Email: `MAIL_TRANSPORT`, `SMTP_*`, `MAIL_FROM` (see [Email](../../docs/DEPLOYMENT_AND_ENV.md#3-email-delivery-status)). Full list: [DEPLOYMENT_AND_ENV.md](../../docs/DEPLOYMENT_AND_ENV.md). |
| Vercel, application | `NEXT_PUBLIC_WEBSITE_URL` (required: the deploy stops without it), `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` |
| Vercel, website | `NEXT_PUBLIC_APP_URL` and `BACKEND_URL` (both required: the deploy stops without them) |

## Dashboard toggles (avoid double deploys)

**Vercel (`candela-app`):**
- Root Directory: `apps/candela-app`
- Framework: Next.js
- Disable automatic Git production deploys (Actions deploys via CLI)

**Vercel (`candela-web`, the public website):** a second project in the same account
- Root Directory: `apps/candela-web`
- Framework: Next.js
- Disable automatic Git production deploys

Set up the website project first. The application needs the website's address before its next deploy.

**Render (`candela-backend`):**
- Branch: `main`
- Build Command: `cd apps/candela-backend && npm install && npm run build`
- Start Command: `cd apps/candela-backend && node dist/main.js`
- Env: `DATABASE_URL` + `DATABASE_URL_DIRECT` (Supabase session pooler), `NODE_ENV=production`
- **Auto-Deploy: Off** — Actions triggers the Deploy Hook after CI on `main`

## Release flow

1. Branch from `develop` → PR → wait for **CI Build** → merge to `develop`
2. PR `develop` → `main` → wait for **CI Build** → merge
3. One Actions run on `main`: CI then the Vercel and Render deploys (+ mobile APK if mobile/shared changed)
4. Confirm:
   - Actions green (`CI Build` → deploys)
   - Slack `#web-app` shows application/website/backend started/succeeded (or failed)
   - Vercel production updated
   - Render deploy from the hook
   - `GET https://<render-host>/api/health` → `database: connected`
   - The website address loads the home page, and **Sign in** opens the application
   - If mobile changed: `#mobile-app` shows APK build + download link

### Mobile APK (first time)

`app.json` stays on candelaapp. CI fails over to Satvik then Sri Sai EAS projects when candelaapp hits the Free Android quota. Each Expo **team** needs: the shared Android keystore (`com.candela.app`), and a team access token in GitHub secrets. Tokens are **not** on Project → Credentials; use Account → Access tokens (URLs above).
