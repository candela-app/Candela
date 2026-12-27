import type { HelpQuestion } from '@/components/patient/HelpPage';

export const DOCTOR_HELP: HelpQuestion[] = [
  {
    ask: 'How do I add a Spark?',
    answer:
      'Open My Sparks and choose Create Spark. We email the Spark a link to set their own password. Sparks can also link to you with your DocID, and you accept them under Transfers.',
  },
  {
    ask: 'A Spark did not get the invitation. What can I do?',
    answer: 'Ask them to look in their spam folder. Then open Invitations and choose Send again. A new link replaces the old one.',
  },
  {
    ask: 'What does “games a day” change?',
    answer:
      'It sets how many games the Spark’s home page suggests each day. The Spark can still play any game in their plan. If you do not choose, the page suggests 4.',
  },
  {
    ask: 'Why is a Spark under Sparks to review?',
    answer:
      'They stopped, play much less than the week before, have no games, or their accuracy is lower in the same game and level. It is a reason to look, not a medical result.',
  },
  {
    ask: 'Does the Spark know when I open their information?',
    answer: 'Yes. Sparks see who opened their record, and when, on their Privacy page.',
  },
  {
    ask: 'Does practice at home replace therapy at the clinic?',
    answer: 'No. It adds practice between visits. You decide which games fit the Spark’s treatment.',
  },
];
