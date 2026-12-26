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
- Each time a doctor opens a patient's profile, results or hospital records, it is saved. Patients see the list on their profile page. Repeat views within 30 minutes count as one visit. Lists of many patients are not logged.
- **How to check:** open a patient as their doctor, then sign in as that patient and open the profile page.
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

## Part 2. Next

| No. | Item | Waiting for | Built | Reviewed |
|---|---|---|---|---|
| 6 | Close account and download my information | Decision on how long hospital patients' records are kept | ☐ | ☐ |
| 7 | Second sign-in step for doctors and administrators | Nothing | ☐ | ☐ |
| 8 | Practice reminders by email | Decision on how often | ☐ | ☐ |
| 9 | Items 1 and 3 in the phone app | Nothing | ☐ | ☐ |
| 10 | Before and after report for doctors | Best after the game scoring fixes | ☐ | ☐ |
| 11 | More languages | Which languages, and a translator | ☐ | ☐ |
| 12 | Backups, with a practice restore | Checking the Supabase plan | ☐ | ☐ |

## Part 3. Needed from the business

- [ ] Company legal name and address, contact email, grievance officer and court city for the legal pages
- [ ] A lawyer reads the consent page, Privacy Policy and Terms
- [ ] Own domain, and a paid Vercel plan before taking payments

**Postponed by decision:** separate test environment and test database.
