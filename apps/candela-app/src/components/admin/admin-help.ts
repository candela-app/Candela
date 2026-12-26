import type { HelpQuestion } from '@/components/patient/HelpPage';

export const ADMIN_HELP: HelpQuestion[] = [
  {
    ask: 'How do I add a doctor?',
    answer: 'Open Doctors and choose Add doctor. We email them a link to set their own password. Each doctor gets a DocID for linking patients.',
  },
  {
    ask: 'How do I add a patient?',
    answer: 'Doctors add their own patients. A patient can also create an account and link to a doctor with the doctor’s DocID.',
  },
  {
    ask: 'Someone did not get the invitation. What can I do?',
    answer: 'Ask them to look in their spam folder. Then open Invitations and choose Send again. The new link replaces the old one.',
  },
  {
    ask: 'What is the difference between Suspend and End membership?',
    answer:
      'Suspend is temporary: the doctor cannot see your patients until you reactivate them. End membership is permanent: to come back, the doctor must accept a new invitation. Move their patients to another doctor first.',
  },
  {
    ask: 'How do I move a patient to another doctor?',
    answer: 'Open Transfers, choose the patient and enter the new doctor’s DocID. We email the patient, and nothing changes until they confirm.',
  },
  {
    ask: 'Why can’t I see patients’ results?',
    answer: 'Results are between the patient and their doctor. You can see on which days patients practised, under Patient activity.',
  },
  {
    ask: 'Can more than one person manage our account?',
    answer: 'Yes. Open Administrators to add or remove people. Each person uses their own email and password.',
  },
];
