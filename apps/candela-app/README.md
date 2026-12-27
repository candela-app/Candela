# candela-app

Next.js application for Candela: sign-in, plus the patient, doctor, hospital admin and super admin areas. The public pages are in [candela-web](../candela-web/README.md).

## Local run

From the repo root, after `npm install`:

```bash
npm run build:shared
npm run dev:backend   # in one terminal
npm run dev:app       # in another
```

Opens on http://localhost:3000. Requests to `/api/*` are passed on to the backend.

## Environment

| Name | Purpose |
|---|---|
| `BACKEND_URL` or `NEXT_PUBLIC_API_URL` | Backend address. Default `http://localhost:3001` |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google sign-in, same as the backend's web client ID |
| `NEXT_PUBLIC_WEBSITE_URL` | Public website address. Default `http://localhost:3002`. Required on Vercel |

## Main routes

| Route | Who it is for |
|---|---|
| `/` | Opens sign-in, or the person's own area when signed in |
| `/dashboard` | Patients |
| `/doctor` | Doctors |
| `/admin` | Hospital admins ([guide](../../docs/ADMIN_GUIDE.md)) |
| `/super-admin` | Super admins |
| `/accept-invitation`, `/org-invitation`, `/docid/confirm`, `/docid/reject`, `/reset-password` | Pages opened from emails |

Colours, wording and shared parts: [UI guide](../../docs/UI_GUIDE.md). Graphs: [Graphs and insights](../../docs/GRAPHS_AND_INSIGHTS.md).

Rebuild `packages/shared` after changing it, because the backend uses its compiled output. Play rules for each game are in `src/components/*/WALKTHROUGH.md`.
