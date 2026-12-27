# Candela Platform Architecture

Canonical technical architecture for the Candela monorepo. Authentication and role flows: [AUTH_AND_ROLES_FLOW.md](./AUTH_AND_ROLES_FLOW.md). Environment and external setup: [DEPLOYMENT_AND_ENV.md](./DEPLOYMENT_AND_ENV.md). Chronological decisions: [CANDELA_ARCHITECTURE_CHANGE_LOG.md](./CANDELA_ARCHITECTURE_CHANGE_LOG.md). Docs index: [README.md](./README.md).

On screen a patient is called a **Spark**. Code, APIs, tables and this document say `patient`.

This document reflects the **implemented** application (entities, controllers, migrations, clients). Email is live through Brevo; an own email domain and several live integrations remain **pending** — see [DEPLOYMENT_AND_ENV.md](./DEPLOYMENT_AND_ENV.md).

---

## 1. System overview

Candela is a precision visual and cognitive therapy platform. Interactive exercises run on Web and Mobile (Expo). A single NestJS backend is authoritative for identity, access control, clinical ownership, sessions, invitations, and audit.

### Diagram 1 — Candela system architecture

```mermaid
flowchart TB
  subgraph Clients
    P[Patient]
    D[Doctor]
    HA[Hospital Admin]
    SA[Super Admin]
  end

  subgraph Site["apps/candela-web — Next.js"]
    WMarketing[Public website]
  end

  subgraph Web["apps/candela-app — Next.js"]
    WApps[Patient / Doctor / Admin / Super Admin apps]
  end

  subgraph Mobile["apps/candela-mobile — Expo"]
    MApps[Patient / Doctor / Admin workflows]
  end

  subgraph Backend["apps/candela-backend — NestJS API"]
    Auth[Authentication and JWT]
    Authz[Role and organisation authorisation]
    Domains[Domain modules: profiles, memberships, DocID, prescriptions, sessions, announcements, emergency audit]
  end

  Shared["packages/shared — catalog, scoring, profile and trial contracts"]

  DB[(PostgreSQL)]
  Storage[Supabase Storage — private buckets]
  Mail["MailService — SMTP / log\nBrevo SMTP; own domain pending"]

  P --> Web
  P --> Mobile
  D --> Web
  D --> Mobile
  HA --> Web
  HA --> Mobile
  SA --> Web

  WMarketing -->|Sign in links| WApps
  WMarketing -->|Contact form| Backend
  Site --> Shared
  Web --> Shared
  Mobile --> Shared
  Backend --> Shared

  Web -->|REST cookies| Backend
  Mobile -->|REST Bearer| Backend

  Auth --> DB
  Authz --> DB
  Domains --> DB
  Domains --> Storage
  Domains --> Mail
```

**Boundaries**

| Layer | Responsibility |
|---|---|
| `packages/shared` | Game catalog, levels, scoring formulas, insights and analytics calculations, session types, profile/trial types, shared contracts |
| `apps/candela-backend` | Authoritative auth, ownership, memberships, prescriptions, sessions, profiles, trials, invitations, emergency audit |
| `apps/candela-web` | Next.js public website. No sign-in state; its only backend call is the contact form |
| `apps/candela-app` | Next.js role applications: sign-in, dashboards, games |
| `apps/candela-mobile` | Expo equivalent supported workflows |
| `apps/candela-tv` | Future TV client (not in current wave scope) |

---

## 2. Monorepo layout

```
Candela/
├── apps/
│   ├── candela-web/          Next.js App Router (public website)
│   ├── candela-app/          Next.js App Router (application)
│   ├── candela-backend/      NestJS API (shared by web / mobile / TV)
│   ├── candela-mobile/       Expo / React Native
│   └── candela-tv/           TV (platform TBD)
├── packages/
│   └── shared/               Pure TypeScript shared across clients and backend
└── docs/                     Architecture and operational guides
```

Notable backend modules: `auth`, `profiles`, `memberships`, `docid`, `prescriptions`, `game-sessions`, `announcements`, `super-admin`, `audit`, `mail`, `familiar-faces`, `entities`, `migrations`.

---

## 3. Technology stack

| Layer | Technology |
|---|---|
| Web | Next.js (App Router), TypeScript, Tailwind CSS |
| Mobile | React Native + Expo |
| Backend | NestJS, TypeORM, JWT, bcrypt |
| Database | PostgreSQL (hosted on Supabase) |
| Object storage | Supabase Storage (private buckets) |
| Monorepo | npm workspaces |

---

## 4. Role model

| Role | Code value | Responsibility |
|---|---|---|
| **Super Admin** | `super_admin` | Create, invite and pause organisations, platform totals, trials, games on/off, account recovery, announcements, audit log. Interventions need a reason and are audited. Does **not** perform routine hospital administration. |
| **Hospital Admin** | `admin` | Own organisation only: doctors, memberships, org profile, internal reassignment requests, org-scoped patients. |
| **Doctor** | `doctor` | Treat assigned patients, prescribe, analytics. May belong to multiple organisations. One account, one DocID (`doctors.referral_code`). |
| **Patient** | `patient` | Play permitted exercises, view own progress. May be doctor-assigned and/or org-owned. |
| **Self-user** | patient with `origin = self_signup` | Independent signup. May have **no doctor** and **no organisation**. `patients.organization_id = NULL` is **valid**, not corrupted. |

---

## 5. Identity and relationship model

### Diagram 2 — User and organisation relationships

```mermaid
erDiagram
  USER ||--o| PATIENT : "role patient"
  USER ||--o| DOCTOR : "role doctor"
  USER }o--o| ORGANIZATION : "legacy users.organization_id"
  PATIENT }o--o| ORGANIZATION : "patients.organization_id owning org"
  PATIENT }o--o| DOCTOR : "patients.doctor_id assignment"
  DOCTOR ||--o{ MEMBERSHIP : "doctor_organization_memberships"
  ORGANIZATION ||--o{ MEMBERSHIP : "memberships"
  ORGANIZATION ||--o{ USER : "admins via users.organization_id"

  USER {
    uuid id
    string email
    string role
    uuid organization_id "legacy default only"
  }
  PATIENT {
    uuid user_id
    uuid organization_id "authoritative ownership"
    uuid doctor_id "assignment"
    string origin
  }
  DOCTOR {
    uuid user_id
    string referral_code "DocID"
  }
  MEMBERSHIP {
    uuid doctor_id
    uuid organization_id
    string membership_status
    boolean is_primary
  }
  ORGANIZATION {
    uuid id
    string code
  }
```

### Three distinct patient/doctor concepts

| Concept | Field | Meaning |
|---|---|---|
| Owning organisation | `patients.organization_id` | Authoritative organisation that owns the patient record |
| Assigned doctor | `patients.doctor_id` | Currently treating doctor |
| Doctor memberships | `doctor_organization_memberships` | Which organisations the doctor may work in |

They are separate because a doctor may belong to several organisations while a patient has **one** owning organisation at a time. Changing a doctor's primary membership **must never** silently change patient ownership.

### Doctor access to a patient (fail closed)

All of the following must hold:

1. `patients.doctor_id` equals the acting doctor.
2. `patients.organization_id` is non-null.
3. The doctor has an **active** membership in that owning organisation.

There is **no** primary-organisation fallback.

### Organisation membership

- Statuses: `active` | `suspended` | `ended` (historical rows retained).
- At most one logical active membership per doctor–organisation pair (enforced in service logic / uniqueness).
- `is_primary` marks the doctor's default organisation for legacy reference sync.
- Doctor organisation invitations (`doctor_organization_invitations`) activate membership only after the **authenticated invitee** accepts.

### Diagram 9 — Doctor membership lifecycle

```mermaid
stateDiagram-v2
  [*] --> active: Invitation accepted or doctor added
  active --> suspended: Hospital admin suspends
  suspended --> active: Hospital admin reactivates
  active --> ended: No patients left in this organisation
  suspended --> ended: No patients left in this organisation
  ended --> [*]
```

- **Suspend** works while patients remain. Access stops at once because rule 3 above fails; `patients.doctor_id` does not change.
- **End** returns 409 until every patient in that organisation is transferred. An ended row is never reopened: inviting the doctor back creates a new row.
- Each change writes `organization_audit_logs`. The doctor's login, DocID and other organisations are not affected.
- Membership rows are kept when the doctor or organisation is deleted.

**Authoritative access:** `doctor_organization_memberships`.

**Legacy field:** `users.organization_id` is a default/announcement reference only. It is synchronised to the active primary membership (or cleared when none exists). It is **not** an authorisation source for doctor–patient access.

---

## 6. Identity profiles and completion

Shared completion rules live in `packages/shared` (`profile-completion.ts`). Clients must not invent required fields.

### Patient (`patients` + `users`)

| Field | Owner | Required for completion | Notes |
|---|---|---|---|
| name | `users` | Yes | |
| email | `users` | — | Account identity; not toggled by complete |
| phone | `users` | Yes | |
| date_of_birth | `patients` | Yes | ISO date; not future |
| gender | `patients` | No | Optional |
| preferred_language | `patients` | Yes | |
| city / state | `patients` | Yes | |
| country | `patients` | Yes | ISO 3166-1 alpha-2 (length 2) |
| profile_photo_path | `patients` | No | Upload via API; signed URL in responses |
| guardian_* | `patients` | Yes if age &lt; 18 | Name, phone, relationship |
| identity_profile_completed_at | `patients` | — | Null = incomplete |
| account_activated_at | `patients` | — | Activation (not profile) |
| trial_started_at / trial_ends_at | `patients` | — | Trial (not profile) |

### Doctor (`doctors` + `users`)

| Field | Owner | Required for completion | Notes |
|---|---|---|---|
| name / phone | `users` | Yes | |
| email | `users` | — | |
| referral_code | `doctors` | — | **DocID** — system identifier; not editable via profile |
| professional_title | `doctors` | Yes | |
| specialization | `doctors` | Yes | |
| qualifications | `doctors` | Yes | Non-empty JSON string array |
| preferred_language | `doctors` | Yes | |
| years_experience | `doctors` | No | Optional |
| external_registration_id | `doctors` | No | External professional ID — **not** DocID |
| profile_photo_path | `doctors` | No | |
| identity_profile_completed_at | `doctors` | — | |

### Organisation (`organizations`)

| Field | Required for completion | Notes |
|---|---|---|
| name | Yes | |
| code | — | Unique org code at create |
| contact_email | Yes | |
| organization_type | Yes | Free string |
| contact_phone | Yes | |
| address_line1 | Yes | |
| address_line2 | No | |
| city / state | Yes | |
| country | Yes | Length 2 |
| website | No | |
| license_number | No | |
| logo_path | No | Upload via API |
| identity_profile_completed_at | — | |

### Completion behaviour

- `identity_profile_completed_at` null ⇒ incomplete.
- Partial `PATCH` is allowed; explicit `POST …/profile/complete` validates required fields.
- Soft onboarding: dismissible banner (~24h local dismiss via `PROFILE_PROMPT_DISMISS_MS`). **Does not block gameplay.**
- Independent of account activation, trial, and any future subscription.

---

## 7. Trial lifecycle

**Rule:** Eligible patients receive one seven-day free trial starting at the **first successful authenticated session** (login / session build), not first gameplay.

### Diagram 6 — Trial lifecycle

```mermaid
flowchart LR
  A[Account created] --> B[Invitation optional]
  B --> C[Account activated]
  C --> D[First successful login / session]
  D --> E[Atomic UPDATE sets trial_started_at and trial_ends_at]
  E --> F[Seven-day window]
  F --> G[Later logins read same window — no reset]
```

- Columns: `patients.trial_started_at`, `patients.trial_ends_at`.
- Implementation: conditional `UPDATE … WHERE trial_started_at IS NULL … RETURNING …` in `AuthService.ensurePatientTrialStarted`.
- Server clock is authoritative.
- Not started by invitation delivery, profile completion, or game-session creation alone.
- No payment-provider integration in this wave.

---

## 8. Patient transfer workflows

DocID requests live in `docid_requests` with hashed confirm tokens and history in `patient_docid_history`.

### Diagram 5 — Patient transfer workflows

```mermaid
flowchart TB
  subgraph PatientInitiated
    PI1[Patient enters DocID]
    PI2{Same owning org?}
    PI3[Optional explicit organizationId for cross-org]
    PI4[Receiving doctor must be active in target org]
    PI5[Receiving doctor accepts]
    PI6[Transactional ownership and assignment update]
    PI1 --> PI2
    PI2 -->|yes| PI4
    PI2 -->|no / first link| PI3 --> PI4
    PI4 --> PI5 --> PI6
  end

  subgraph HospitalAdmin
    HA1[Admin selects patient and target DocID]
    HA2[Same patients.organization_id only]
    HA3[Current doctor active or suspended, new doctor active, in admin org]
    HA4[Patient confirms via email link or dashboard]
    HA5[Assignment updated — ownership unchanged]
    HA1 --> HA2 --> HA3 --> HA4 --> HA5
  end

  subgraph SuperAdmin
    SA1[SA selects patient, DocID, target organizationId]
    SA2[Destination doctor active in target org]
    SA3[X-Emergency-Reason + audit]
    SA4[Patient confirms via email link]
    SA5[Ownership and assignment updated]
    SA1 --> SA2 --> SA3 --> SA4 --> SA5
  end
```

| Workflow | Initiator | Acceptor (implemented) | Ownership change |
|---|---|---|---|
| Patient attach / change (`self` / `change`) | Patient | **Receiving doctor** | May set or change org when explicit `organizationId` provided |
| Hospital Admin internal (`internal`) | Hospital Admin | **Patient** (email or dashboard confirm) | Unchanged (`patients.organization_id` preserved) |
| Super Admin cross-org (`internal` + target org) | Super Admin | **Patient** (email confirm) | Moves to target organisation |

A request expires after 48 hours by default. A newer request replaces an older pending one, and a patient can cancel their own.

Do not merge these into one generic process.

---

## 9. Super Admin emergency access

Sensitive Super Admin operations require header `X-Emergency-Reason` (server-validated, non-empty). Ordinary platform operations (list/create organisations, metrics, activity, insights, announcements) do not. Creating an organisation and changing an announcement are audited without a reason.

**Privacy boundary (server-enforced):** Super Admin responses never contain a doctor's organisations, membership counts, statuses or dates, doctor–patient assignments, or activity of one organisation. `/api/admin/*` and the membership routes are hospital-admin only, except `DELETE /api/admin/doctors/:id`, which is Super Admin only. `organization_audit_logs` and the before/after JSON of `emergency_audit_logs` are not shown to Super Admin. One approved exception: `GET /api/super-admin/patients` (follow-up calls) includes the patient's organisation name, not the doctor.

**Games:** a row in `disabled_games` turns a catalog game off. `/api/auth/me` leaves it out of `allowedModuleIds` and lists it in `disabledModuleIds`; prescribing it returns 409. Existing prescriptions and results stay.

### Diagram 7 — Emergency intervention

```mermaid
sequenceDiagram
  actor SA as Super Admin
  participant API as NestJS
  participant Authz as Reason + role checks
  participant Dom as Domain service
  participant Audit as emergency_audit_logs
  participant Mail as MailService
  actor HA as Hospital Admin

  SA->>API: Sensitive request + X-Emergency-Reason
  API->>Authz: Validate role and reason
  alt Missing / blank reason
    Authz-->>SA: 400
  else Valid
    API->>Dom: Execute with ownership / membership rules intact
    Dom-->>API: Result or error
    API->>Audit: Insert audit row outcome success or failure
    opt Successful mutating intervention with organisation
      API->>Mail: Notify hospital admins action category + audit reference
      Mail-->>HA: Notice email when SMTP configured
    end
    API-->>SA: Response
  end
```

Table `emergency_audit_logs` (migration `AddEmergencyAuditLogs1800000000000`): actor, role, organisation, resource, action, reason, outcome, correlation id, optional before/after JSON, timestamp.

**Guarantees:** Application APIs do not expose update/delete for audit rows (insert-only). This is **not** a database-level immutability guarantee (no DB role lockdown documented).

Ownership, membership, and DocID transfer integrity rules are **not** bypassed by emergency access.

---

## 10. Email and storage (implementation vs configuration)

| Concern | Application code | External setup |
|---|---|---|
| Invitation / DocID / reset / emergency notify | `MailService` (SMTP or `log`) | Brevo SMTP configured; own domain **pending** |
| Profile photos / logos | Upload + signed URLs | Private `profile-photos` bucket + Supabase secrets |
| Familiar Faces | Separate bucket | `familiar-faces` |

**Email delivery status: live through Brevo. Password reset and doctor invitation delivery checked on 2026-12-24; own domain pending.**

With `MAIL_TRANSPORT=log`, sends are skipped (return `false`); some callers also print redacted links for local debugging.

---

## 11. Design principles

1. Shared package is the contract for games and identity completion helpers.
2. Backend is authoritative for security and clinical ownership.
3. Dual auth: httpOnly cookies (web) and Bearer (mobile).
4. Fail-closed organisation and patient access.
5. Finished plays only enter `game_sessions` analytics — see [SESSION_METRICS_AND_ANALYTICS.md](./SESSION_METRICS_AND_ANALYTICS.md).

---

## 12. Insights and analytics

The doctor's graphs are worked out on each request from `game_sessions`, `prescriptions` and `prescription_revisions`. No results are stored.

| Step | Where |
|---|---|
| Access check, access log, queries | `PatientInsightsService` and `DoctorController` in `apps/candela-backend/src/auth` |
| Averages, comparison, wording | `patient-insights.ts` and `game-analytics.ts` in `packages/shared/src` |
| Drawing | `DoctorPatientInsights.tsx`, `DoctorGameAnalytics.tsx`, `ProgressCharts.tsx` in `apps/candela-app` |

- Scores are visible only to the patient and their doctor. Hospital Admin and Super Admin endpoints return totals without scores.
- `game_sessions.metrics_version` marks sessions saved before a scoring correction. They are shown but not compared.
- Rules and limits: [GRAPHS_AND_INSIGHTS.md](./GRAPHS_AND_INSIGHTS.md).

---

## 13. Related documents

| Doc | Focus |
|---|---|
| [AUTH_AND_ROLES_FLOW.md](./AUTH_AND_ROLES_FLOW.md) | Login, invitations, Option C, sessions, scoping |
| [GRAPHS_AND_INSIGHTS.md](./GRAPHS_AND_INSIGHTS.md) | Every graph: rules, colours, APIs, code |
| [UI_GUIDE.md](./UI_GUIDE.md) | Colours, words, menus, shared parts |
| [DEPLOYMENT_AND_ENV.md](./DEPLOYMENT_AND_ENV.md) | Env vars, migrations, pending external QA |
| [DOCID_AND_MAIL.md](./DOCID_AND_MAIL.md) | DocID request mail details |
| [CANDELA_ARCHITECTURE_CHANGE_LOG.md](./CANDELA_ARCHITECTURE_CHANGE_LOG.md) | Decisions by date, newest first |
