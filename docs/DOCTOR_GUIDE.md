# Doctor Portal Clinical Guide

## Overview

The **Doctor Portal** (`/doctor`) gives ophthalmologists, optometrists, and vision therapists a dedicated workspace to onboard patients, customize therapy prescriptions, and track assignments.

Docs index: [README.md](./README.md). How to read session charts: [SESSION_METRICS_AND_ANALYTICS.md](./SESSION_METRICS_AND_ANALYTICS.md).

---

## 1. Clinician Workflow

```mermaid
graph TD
    Doctor[Doctor Dashboard /doctor]
    Doctor --> HeaderBadge["Clinic DocID Badge"]
    Doctor --> CreatePatient["Onboard New Patient"]
    Doctor --> SearchPatients["Real-Time Patient Search"]
    Doctor --> SelectPatient["Select Patient"]

    SelectPatient --> PrescribeModules["Toggle Module Prescriptions"]
    PrescribeModules --> ConfigLevels["Granular Level Playlist Selection"]
    Doctor --> Incoming["Incoming Self-signup attach requests"]
```

---

## 1a. Pages in the side menu

| Group | Pages |
|---|---|
| Workspace | Overview, My patients, Invitations, Prescriptions, Transfers |
| Follow-up | Patients to review, Recent practice, Hospital records |
| Insights | Insights (graphs of all your patients), Analytics, Games guide |
| Account | My clinics, Announcements, My profile, Help |

**Patients to review** is a reason to look, not a medical result. **Games a day**, on a patient's Prescription page, sets how many games their Home page suggests. The usual number is 4.

---

## 2. Onboarding Patients

1. Enter patient **Name**, **Phone** and **Email**. The password is optional.
2. Click **Create patient**. Without a password, the patient gets an email to set their own.
3. The patient is automatically linked to the clinician's **DocID** (`origin: doctor_created`).
4. A success toast confirms patient creation and auto-selects the patient for immediate prescription setup.

---

## 2a. If your hospital changes your membership

- **Suspended:** you cannot open that hospital's patients until the hospital reactivates you.
- **Ended:** you have left that hospital. To return, accept its new invitation.

Your login, DocID and other hospitals keep working either way.

---

## 2b. Incoming attach and reassignment

Patients can enter your DocID on **`/docid`** (header **DocID** from their dashboard) to **attach** (no doctor yet) or **switch** (already linked to someone else). **You** get the confirmation email (not the patient). Confirm or reject from the email, or from **Incoming attach requests** on `/doctor` if the mail is in spam.

After you confirm, prescribe modules — the patient then only sees what you assign.

See [DOCID_AND_MAIL.md](./DOCID_AND_MAIL.md).

---

## 3. Real-Time Patient Search

- **Search Bar**: Positioned at the top of the Patients list.
- **Search Scope**: Instantly filters by patient **name**, **email**, or **phone number** as you type.
- **Quick Clear**: Click the `X` icon inside the search input to reset the filter.

---

## 4. Customizing Prescriptions & Level Playlists

### Module Toggling
- Switch any therapy module **ON** or **OFF** for the selected patient.
- When a module is turned **ON**, all difficulty levels are enabled by default for clinical flexibility.

### Granular Level Playlist Customization
- Expand any prescribed module to view its individual difficulty tiers (e.g. Level 1 Easy, Level 2 Medium, Level 3 Complex, Speed/Contrast variations).
- Check or uncheck specific levels to assign tailored playlists matching the patient's visual motor recovery stage.
- Changes save instantly to the backend with confirmation toast notifications.

---

## 5. Patient analytics

On a patient’s page, charts share the same model as the patient dashboard.

- **Wrong taps** = hit the wrong stimulus. **Misses** = empty space / wheel. **Timeouts** = target expired. Accuracy uses all three in the denominator.
- Only **finished** plays appear (cleared, timeout, or completed). A quit does not pollute the line.
- X-axis is **Date**. Same-day plays are pooled into one dot; hover/tap to see each Session #.
- Pick **one module**. Optionally pick a **level**; leave Level on All levels for the whole module. Efficiency (Index of Performance) is the speed–accuracy line when Accuracy and RT disagree. **Time to finish** is mean sitting length in that bucket (best = shortest). Same module, level, and From–To filters as the other charts — not avg reaction time.

Full formulas, per-game mapping, and planned daily visit IDs: [SESSION_METRICS_AND_ANALYTICS.md](./SESSION_METRICS_AND_ANALYTICS.md).
