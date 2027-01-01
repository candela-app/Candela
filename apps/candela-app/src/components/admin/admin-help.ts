import type { HelpQuestion } from '@/components/patient/HelpPage';

export const ADMIN_HELP: HelpQuestion[] = [
  {
    ask: 'How do I add a doctor?',
    answer: 'Open Doctors and choose Add doctor. We email them a link to set their own password. Each doctor gets a DocID for linking Sparks.',
  },
  {
    ask: 'How do I add a Spark?',
    answer: 'Doctors add their own Sparks. A Spark can also create an account and link to a doctor with the doctor’s DocID.',
  },
  {
    ask: 'Someone did not get the invitation. What can I do?',
    answer: 'Ask them to look in their spam folder. Then open Invitations and choose Send again. The new link replaces the old one.',
  },
  {
    ask: 'What is the difference between Suspend and End membership?',
    answer:
      'Suspend is temporary: the doctor cannot see your Sparks until you reactivate them. End membership is permanent: to come back, the doctor must accept a new invitation. Move their Sparks to another doctor first.',
  },
  {
    ask: 'How do I move a Spark to another doctor?',
    answer: 'Open the Spark and choose Move to another doctor, or open Transfers. We email the Spark, and nothing changes until they confirm.',
  },
  {
    ask: 'Why can’t I see Sparks’ results?',
    answer: 'Results are between the Spark and their doctor. You can see on which days Sparks practised, under Spark activity.',
  },
  {
    ask: 'Can more than one person manage our account?',
    answer: 'Yes. Open Administrators to add or remove people. Each person uses their own email and password.',
  },
];
