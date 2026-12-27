# Doctor Portal Clinical Guide

## Overview

The **Doctor Portal** (`/doctor`) gives ophthalmologists, optometrists, and vision therapists a dedicated workspace to onboard Sparks, customize therapy prescriptions, and track assignments.

Docs index: [README.md](./README.md). How to read the graphs: [section 5](#5-insights-and-analytics-of-one-spark).

---

## 1. Clinician Workflow

```mermaid
graph TD
    Doctor[Doctor Dashboard /doctor]
    Doctor --> HeaderBadge["Clinic DocID Badge"]
    Doctor --> CreatePatient["Onboard New Spark"]
    Doctor --> SearchPatients["Real-Time Spark Search"]
    Doctor --> SelectPatient["Select Spark"]

    SelectPatient --> PrescribeModules["Toggle Module Prescriptions"]
    PrescribeModules --> ConfigLevels["Granular Level Playlist Selection"]
    Doctor --> Incoming["Incoming Self-signup attach requests"]
```

---

## 1a. Pages in the side menu

| Group | Pages |
|---|---|
| Workspace | Overview, My Sparks, Invitations, Prescriptions, Transfers |
| Follow-up | Sparks to review, Recent practice, Hospital records |
| Insights | Insights (graphs of all your Sparks), Analytics, Games guide |
| Account | My clinics, Announcements, My profile, Help |

**Sparks to review** is a reason to look, not a medical result. **Games a day**, on a Spark's Prescription page, sets how many games their Home page suggests. The usual number is 4.

---

## 2. Onboarding Sparks

1. Enter Spark **Name**, **Phone** and **Email**. The password is optional.
2. Click **Create Spark**. Without a password, the Spark gets an email to set their own.
3. The Spark is automatically linked to the clinician's **DocID** (`origin: doctor_created`).
4. A success toast confirms Spark creation and auto-selects the Spark for immediate prescription setup.

---

## 2a. If your hospital changes your membership

- **Suspended:** you cannot open that hospital's Sparks until the hospital reactivates you.
- **Ended:** you have left that hospital. To return, accept its new invitation.

Your login, DocID and other hospitals keep working either way.

---

## 2b. Incoming attach and reassignment

Sparks can enter your DocID on **`/docid`** (header **DocID** from their dashboard) to **attach** (no doctor yet) or **switch** (already linked to someone else). **You** get the confirmation email (not the Spark). Confirm or reject from the email, or from **Incoming attach requests** on `/doctor` if the mail is in spam.

After you confirm, prescribe modules — the Spark then only sees what you assign.

See [DOCID_AND_MAIL.md](./DOCID_AND_MAIL.md).

---

## 3. Real-Time Spark Search

- **Search Bar**: Positioned at the top of the Sparks list.
- **Search Scope**: Instantly filters by Spark **name**, **email**, or **phone number** as you type.
- **Quick Clear**: Click the `X` icon inside the search input to reset the filter.

---

## 4. Customizing Prescriptions & Level Playlists

### Module Toggling
- Switch any therapy module **ON** or **OFF** for the selected Spark.
- When a module is turned **ON**, all difficulty levels are enabled by default for clinical flexibility.

### Granular Level Playlist Customization
- Expand any prescribed module to view its individual difficulty tiers (e.g. Level 1 Easy, Level 2 Medium, Level 3 Complex, Speed/Contrast variations).
- Check or uncheck specific levels to assign tailored playlists matching the Spark's visual motor recovery stage.
- Changes save instantly to the backend with confirmation toast notifications.

---

## 5. Insights and Analytics of one Spark

"Spark" is the name Kandela uses for a patient.

On a Spark's page, start with **Insights** for the whole picture. Open **Analytics** for one game.

**Insights** shows, for 7, 30 or 90 days: a short summary, up to 3 points worth checking, on which days and at what time they practise, progress in each game, and how much of the plan they play.

**Analytics** shows one game and one level at a time, with a graph for accuracy and one for time. **More measures** and the list of sessions are below.

### Reading a graph

- The darker half on the left is the period before. The right half is the period you chose. The average is written above each half.
- The colour under the line says how the two compare: **strong green** is better, **light green** is about the same, **gold** is worse, **grey** cannot be compared. The words are always beside the title.
- For times and mistakes, lower is better. This is written beside the title too.
- A dashed gold line marks a day when the settings changed. A change in the result may come from that.
- Hollow dots use an earlier way of scoring and are not in the averages.

### The results

| Result | Meaning |
|---|---|
| Better | More accurate or faster, and the other did not get worse |
| Steady | No clear change |
| Lower | Less accurate or slower |
| Mixed | Accuracy and speed moved in opposite directions |
| Settings changed | Played with other settings before, so it cannot be compared |
| Too early to say | Fewer than 5 sessions in this period or the one before |

These are game results, not a medical test. Quitting a game early saves nothing, so it never appears.

In the phone app, a Spark's page still has the older charts by date.

How everything is calculated: [GRAPHS_AND_INSIGHTS.md](./GRAPHS_AND_INSIGHTS.md). How one session is scored: [SESSION_METRICS_AND_ANALYTICS.md](./SESSION_METRICS_AND_ANALYTICS.md).
