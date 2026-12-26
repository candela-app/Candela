# candela-web

Kandela's public website: home, blog, contact, privacy and terms. Sign-in, dashboards and games are in [candela-app](../candela-app/README.md).

## Local run

From the repo root, after `npm install`:

```bash
npm run dev:web
```

Opens on http://localhost:3002. Run the application (`npm run dev:app`) to follow the sign-in links, and the backend (`npm run dev:backend`) to send the contact form.

## Environment

| Name | Purpose |
|---|---|
| `NEXT_PUBLIC_APP_URL` | Application address for sign-in and sign-up links. Default `http://localhost:3000` |
| `BACKEND_URL` | Receives contact form messages. Default `http://localhost:3001` |

Both are required on Vercel. Copy `.env.example` to `.env.local` to change them locally.

## Good to know

- The website does not know who is signed in. Every "Sign in" link opens the application, which sends signed-in people to their dashboard.
- Company details in the policies are in `src/components/legal/legal-details.ts`. Blanks show as highlighted labels.
- Activity names and counts come from `packages/shared`, so they stay in step with the games.
