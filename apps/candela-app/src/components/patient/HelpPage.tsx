'use client';

import { ChevronDown } from 'lucide-react';
import styles from '@/components/doctor/DoctorDashboard.module.css';
import { WEBSITE_URL } from '@/lib/website-url';
import { CARD, PatientPageFrame } from './PatientUi';

export interface HelpQuestion {
  ask: string;
  answer: string;
}

const PATIENT_QUESTIONS: HelpQuestion[] = [
  {
    ask: 'Which games should I play today?',
    answer:
      'Home shows a few games for today. They come from your plan, starting with the ones you have not played for the longest time. You can also open any game in your plan from All games.',
  },
  {
    ask: 'Does this replace my visits to the clinic?',
    answer: 'No. Kandela adds extra practice at home. Keep going to your appointments and follow what your doctor tells you.',
  },
  {
    ask: 'What if my eyes hurt, or I feel dizzy or unwell?',
    answer: 'Stop and rest. If it does not go away, or it worries you, contact your doctor before you practise again.',
  },
  {
    ask: 'Why did my games change?',
    answer: 'Your doctor can add, change or remove games in your plan. My doctor shows each change and its date.',
  },
  {
    ask: 'How do I keep my days in a row?',
    answer: 'Finish at least one game each day. Games you leave before the end are not counted.',
  },
  {
    ask: 'Who can see my results?',
    answer: 'Your doctor can see them. Privacy shows who opened your records and when.',
  },
];

export function HelpPage({
  questions = PATIENT_QUESTIONS,
  contactNote = 'Send us a message about the app. For questions about your eyes or your plan, ask your doctor.',
}: {
  questions?: HelpQuestion[];
  contactNote?: string;
}) {
  return (
    <PatientPageFrame title="Help" description="Answers to common questions, and how to reach us.">
      <div className={styles.overviewSplitGrid}>
        <section aria-label="Common questions" className={`${styles.card} divide-y divide-[var(--doc-border)] px-5 sm:px-6`}>
          {questions.map(({ ask, answer }) => (
            <details key={ask} className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded text-[14px] font-semibold focus-visible:outline-2 focus-visible:outline-[var(--doc-primary)] [&::-webkit-details-marker]:hidden">
                {ask}
                <ChevronDown aria-hidden className="size-4 shrink-0 text-[var(--doc-muted)] transition-transform group-open:rotate-180" />
              </summary>
              <p className="mt-2 text-pretty text-[14px] leading-[22px] text-[var(--doc-muted)]">{answer}</p>
            </details>
          ))}
        </section>
        <section className={CARD}>
          <h2 className="text-[16px] font-semibold">Still need help?</h2>
          <p className="mt-2 text-pretty text-[13px] leading-[21px] text-[var(--doc-muted)]">
            {contactNote}
          </p>
          <a href={`${WEBSITE_URL}/contact`} target="_blank" rel="noreferrer" className={`${styles.primaryBtn} mt-4`}>
            Contact us
          </a>
        </section>
      </div>
    </PatientPageFrame>
  );
}
