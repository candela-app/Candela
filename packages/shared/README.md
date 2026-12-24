# @candela/shared

Code used by more than one Candela app: game catalog and rules, scoring and session metrics, profile, trial and phone helpers, and the API types shared with the backend.

```bash
npm run build:shared   # from the repo root, compiles to dist/
npm test               # from the repo root
```

The apps import the compiled output, so rebuild after every change. Code used by only one app belongs in that app.
