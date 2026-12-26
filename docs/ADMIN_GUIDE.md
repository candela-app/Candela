# Admin Panel Guide

The admin panel (`/admin`) is where a hospital or clinic manages its doctors, patients and organisation profile. Hospital admins see only their own organisation.

## Sections

| Section | What it is for |
|---|---|
| Overview | Counts of doctors and patients, and quick actions |
| Doctors | Search and filter doctors, add a doctor, open a doctor to manage their membership |
| Patients | Everyone enrolled in the organisation; resend invitations that have not been accepted |
| Invitations | Doctors and patients who have not opened their account yet; send the invitation again |
| Transfers | Move a patient to another doctor in the organisation |
| Insights | The hospital as graphs: practice each day, patients of each doctor, who has stopped, new patients |
| Patient activity | Who is practising and who has stopped. Dates only; results stay between the patient and their doctor |
| Reports | Monthly totals with a download for Excel. Counts the patients the organisation has now |
| Device records | Records from other devices |
| Announcements | Messages from Kandela |
| Organisation profile | Contact details, address and logo |
| Administrators | Add or remove the people who manage this organisation |
| Activity log | Who changed doctors, administrators and patients' doctors, and when |
| Help | Short answers to common questions |

Lists of doctors and patients are in alphabetical order. The letters at the side jump to a name.

## Administrators

- Any administrator can add another. The new person gets an email to set their own password.
- An administrator sees every doctor and patient of the organisation, so add only people you trust.
- Removing an administrator signs them out at once. Nothing they did is deleted, and they can be added again. You cannot remove yourself.
- If an organisation has no administrator, the Super Admin can add the first one from the hospital's page.

## Adding a doctor

1. Open **Doctors → Add doctor**.
2. Enter a name, phone number with country code (for example `+919876543210`) and email.
3. The doctor gets an email with a link to set their own password. Their 6-character DocID is created automatically.

Doctors change their own name, phone, email and password. Admins cannot.

## Suspend or end a membership

| | Suspend | End membership |
|---|---|---|
| Use it when | The doctor is away or under review | The doctor has left the organisation |
| Can be undone | Yes, with **Reactivate** | No. **Invite back** emails an invitation that starts a new membership |
| Doctor still has patients | Allowed. Patients stay listed under the doctor | Blocked until every patient is transferred |
| Access to patients here | Stops immediately | Stops immediately |
| Doctor's login and DocID | Keep working | Keep working |
| Other organisations | Not affected | Not affected |

While a doctor is suspended, nobody can follow their patients in Candela until the doctor is reactivated or the patients are transferred.

## Transferring a patient

1. Open **Transfers**, choose the patient and enter the new doctor's DocID.
2. The patient confirms by email, or in their dashboard if they already have an account.
3. The patient moves only after confirming. The old DocID stays in their history.

The new doctor must have an active membership. The current doctor may be active or suspended.

See [DOCID_AND_MAIL.md](./DOCID_AND_MAIL.md).

## Signing in

After 10 failed sign-ins for one account within 15 minutes, sign-in is blocked until the 15 minutes pass.
