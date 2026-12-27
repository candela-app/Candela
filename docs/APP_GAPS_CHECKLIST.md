# App checklist: gaps to close before real patients use Kandela

Started 26 December 2026. The games have their own list: [GAMES_CLINICAL_CHECKLIST.md](./GAMES_CLINICAL_CHECKLIST.md).

- **Built** is ticked when the change is made and tested on a separate test database.
- **Reviewed** is for you, after the "How to check" step.

## Part 1. Built, waiting for review

### 1. Recorded consent
- Every patient, doctor and hospital administrator is asked once on the web app, however the account was made. A parent or guardian must agree when the date of birth is under 18. The date, the wording version and the guardian's name are saved.
- **How to check:** sign in as a patient. The "Before you continue" page must appear once and not again.
- **Please also read** the wording on that page and the changed lines in the Privacy Policy.
- [x] Built
- [ ] Reviewed

### 2. Who opened a patient's record
- Each time a doctor opens a patient's profile, results or hospital records, it is saved. Patients see the list under Profile → Privacy in the side menu. Opening the same part again within 1 minute counts once. The Privacy page updates by itself about every 10 seconds. Lists of many patients are not logged.
- **How to check:** open a patient as their doctor, then sign in as that patient and open Profile → Privacy in the side menu.
- [x] Built
- [ ] Reviewed

### 3. Results are not lost when saving fails
- The result stays in the browser and is sent when the connection returns or the patient next opens Kandela.
- **How to check:** turn off the internet just before a game ends, finish it, then turn it back on. The result must appear once in the history.
- [x] Built
- [ ] Reviewed

### 4. Error alerts by email
- Sends an email when the server or a page breaks, without any patient details. The same problem is sent at most once an hour, and at most 10 emails a day.
- **Needs from you:** set `ERROR_ALERT_EMAIL` in Render. No email is sent until then.
- [x] Built
- [ ] Reviewed

### 5. Clear error page and direct first page
- A broken page shows "Something went wrong" with a way back. The app address goes straight to sign-in without a blank page.
- [x] Built
- [ ] Reviewed

### 6. Patient follow-up for the Super Admin
- Super Admin → Patient calls lists every patient with their hospital, last practice and trial dates. The doctor is not shown. It can show only people who stopped practising, or whose trial has ended.
- A call can be saved with its result and a date to call back. Every patient's phone number is shown, unless they asked not to be called.
- A patient without a phone number, such as someone who signed up with Google, must add one before continuing.
- A patient without a date of birth must add it before continuing, and cannot remove it later. If it shows someone under 18, a parent or guardian must agree, even if the patient agreed before.
- **How to check:** open Patient calls, give a reason, choose "No practice for 7 days", then "Trial ended". Save a call with today as the call back date. It must appear under "Call back due".
- [x] Built
- [ ] Reviewed

### 7. Pause a hospital
- The hospital's administrators, and doctors who work only there, cannot sign in. Patients can still practise and nothing is deleted.
- **How to check:** open a hospital as Super Admin and choose "Pause hospital". Its administrator must see a message that the account is paused. "Make active again" lets them back in.
- [x] Built
- [ ] Reviewed

### 8. What the Super Admin can see
- The Super Admin sees Kandela as a whole. The server no longer sends them a hospital's doctors, patients, numbers or activity, on the web or the phone app. The one exception is the hospital name in Patient calls.
- **How to check:** open a hospital as Super Admin. Only its basic details and administrator must appear.
- [x] Built
- [ ] Reviewed

### 9. Super Admin pages
- **Hospitals:** a new hospital's administrator gets an email to set their own password. The invitation can be sent again.
- **Users and access:** find an account by name or email, send a password reset link or a new invitation, sign someone out everywhere, or delete a doctor's account. Each needs a reason.
- **Subscriptions:** running and ended trials. Paid plans wait for the plans and prices.
- **Games:** turn a game off for everyone. Prescriptions and results are kept.
- **Platform activity:** how often patients practise, for all of Kandela together.
- **Audit log:** what Super Admins did, when, and why.
- **Settings:** which services are set up. Keys are never shown.
- **How to check:** turn a game off, then sign in as a patient. The game must be gone. Turn it on again and it must come back. Both changes must be in the audit log.
- [x] Built
- [ ] Reviewed

### 9a. Patient menu and home page
- The patient side menu is open and grouped: Practice, Progress, Care and Account. New pages: Home, My plan, Calendar, Achievements, My doctor, Announcements, Subscription and Help.
- Home suggests up to 4 games for today from the patient's plan, those not played for longest first. The doctor can change the number.
- **How to check:** sign in as a patient and open every menu item. Finish a game: Home, Calendar and Achievements must change.
- [x] Built
- [ ] Reviewed

### 9b. Super Admin insights
- Shows who to take care of, most played and most prescribed games, patients' cities and ages, new patients each week, and when patients practise. Totals for all of Kandela, never for one hospital.
- **How to check:** open Insights and choose a reason under "Who to take care of". The patient call list must show the same number of people.
- [x] Built
- [ ] Reviewed

### 9c. Doctor menu and follow-up pages
- The doctor side menu is open and grouped: Workspace, Follow-up, Insights and Account. It stays visible on a patient's page too.
- New pages: Insights (graphs), Invitations, Patients to review, Recent practice, Hospital records, Games guide, My clinics, Announcements and Help. Overview has a 30-day practice chart. Prescriptions shows each plan and how much of it was played.
- "Patients to review" lists people who stopped, slowed down, never played, have no games, or have lower accuracy in the same game and level. It is a reason to look, not a medical result.
- **Games a day** (1 to 10, usually 4) is set on the patient's Prescription page.
- **How to check:** as a doctor, set games a day to 2 for a patient with at least 3 games. That patient's Home must suggest 2 games.
- [x] Built
- [ ] Reviewed

### 9d. Hospital admin menu
- New pages: Insights (graphs), Invitations, Patient activity, Reports, Announcements, Administrators, Activity log and Help. Practice is shown as dates only, never results.
- The Super Admin can add an administrator to a hospital that has none.
- **How to check:** as a hospital administrator, add a second administrator and then remove them. Both changes must be in the Activity log.
- [x] Built
- [ ] Reviewed

## Part 2. Next

| No. | Item | Waiting for | Built | Reviewed |
|---|---|---|---|---|
| 10 | Close account and download my information | Decision on how long hospital patients' records are kept | ☐ | ☐ |
| 11 | Second sign-in step for doctors and administrators | Nothing | ☐ | ☐ |
| 12 | Practice reminders by email: a switch in the Spark's Settings, off at first. Sent between 5 and 8 in the evening after 2 days without practice, at least 4 days apart, until 30 days without practice. Only the live server sends them | Nothing | ☑ | ☐ |
| 13 | Items 1 and 3 in the phone app | Nothing | ☐ | ☐ |
| 14 | Before and after report for doctors | Best after the game scoring fixes | ☐ | ☐ |
| 15 | More languages | Which languages, and a translator | ☐ | ☐ |
| 16 | Backups, with a practice restore | Checking the Supabase plan | ☐ | ☐ |

## Part 3. Needed from the business

- [ ] Company legal name and address, contact email, grievance officer and court city for the legal pages
- [ ] A lawyer reads the consent page, Privacy Policy and Terms, and confirms that patients who have not yet seen the new wording may be called
- [ ] Plans and prices for patients, whether hospital patients pay, and what happens when a trial ends
- [ ] Own domain, and a paid Vercel plan before taking payments

**Postponed by decision:** separate test environment and test database.
