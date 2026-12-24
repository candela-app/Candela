# candela-app

Next.js website for Candela: public pages, plus the patient, doctor, hospital admin and super admin areas.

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

## Main routes

| Route | Who it is for |
|---|---|
| `/dashboard` | Patients |
| `/doctor` | Doctors |
| `/admin` | Hospital admins ([guide](../../docs/ADMIN_GUIDE.md)) |
| `/super-admin` | Super admins |
| `/accept-invitation`, `/org-invitation`, `/docid/confirm`, `/docid/reject`, `/reset-password` | Pages opened from emails |

Rebuild `packages/shared` after changing it, because the website uses its compiled output. Play rules for each game are in `src/components/*/WALKTHROUGH.md`.
