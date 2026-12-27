# Admin Panel Guide

The admin panel (`/admin`) is where a hospital or clinic manages its doctors, Sparks and organisation profile. Hospital admins see only their own organisation.

"Spark" is the name Kandela uses for a patient.

## Sections

| Section | What it is for |
|---|---|
| Overview | Counts of doctors and Sparks, and quick actions |
| Doctors | Search and filter doctors, add a doctor, open a doctor to manage their membership |
| Sparks | Everyone enrolled in the organisation; resend invitations that have not been accepted |
| Invitations | Doctors and Sparks who have not opened their account yet; send the invitation again |
| Transfers | Move a Spark to another doctor in the organisation |
| Insights | The hospital as graphs: practice each day, Sparks of each doctor, who has stopped, new Sparks |
| Spark activity | Who is practising and who has stopped. Dates only; results stay between the Spark and their doctor |
| Reports | Monthly totals with a download for Excel. Counts the Sparks the organisation has now |
| Device records | Records from other devices |
| Announcements | Messages from Kandela |
| Organisation profile | Contact details, address and logo |
| Administrators | Add or remove the people who manage this organisation |
| Activity log | Who changed doctors, administrators and Sparks' doctors, and when |
| Help | Short answers to common questions |

Lists of doctors and Sparks are in alphabetical order. The letters at the side jump to a name.

## Administrators

- Any administrator can add another. The new person gets an email to set their own password.
- An administrator sees every doctor and Spark of the organisation, so add only people you trust.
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
| Doctor still has Sparks | Allowed. Sparks stay listed under the doctor | Blocked until every Spark is transferred |
| Access to Sparks here | Stops immediately | Stops immediately |
| Doctor's login and DocID | Keep working | Keep working |
| Other organisations | Not affected | Not affected |

While a doctor is suspended, nobody can follow their Sparks in Candela until the doctor is reactivated or the Sparks are transferred.

## Transferring a Spark

1. Open **Transfers**, choose the Spark and enter the new doctor's DocID.
2. The Spark confirms by email, or in their dashboard if they already have an account.
3. The Spark moves only after confirming. The old DocID stays in their history.

The new doctor must have an active membership. The current doctor may be active or suspended.

See [DOCID_AND_MAIL.md](./DOCID_AND_MAIL.md).

## Signing in

After 10 failed sign-ins for one account within 15 minutes, sign-in is blocked until the 15 minutes pass.
