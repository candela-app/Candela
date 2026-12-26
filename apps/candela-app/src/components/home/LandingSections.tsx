'use client';

import {
  ALL_MODULE_IDS,
  GAME_CATALOG,
  GAME_FAMILIES,
  HOW_TO_PLAY,
  type TherapyFamilyId,
} from '@candela/shared';
import { Check, ChevronDown, Minus } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { ActivityScene } from './ActivityScene';
import { GazeLine } from './GazeLine';
import s from './Landing.module.css';
import { ProgressPanel } from './ProgressPanel';
import { TryPractice } from './TryPractice';

/** Plain words for visitors. The app keeps its own family names. */
const SKILLS: Partial<Record<TherapyFamilyId, string>> = {
  spin_field: 'Search while it moves',
  tap_timing: 'Follow and select',
  look_jumps: 'Find it in the crowd',
  glimpse_hold: 'Remember what you saw',
  trace_build: 'Trace and draw',
};

const HOSPITAL_POINTS = [
  ['Add doctors by email', 'Each doctor gets a link, sets their own password and starts.'],
  ['Link patients with a DocID', 'A six-character code connects each patient to the right doctor.'],
  ['Change doctors safely', 'When the hospital moves a patient to a new doctor, the patient confirms it first.'],
  ['Use it at the clinic too', 'The same activities run on a tablet or computer during a visit.'],
];

const ACCESS: Array<{ what: string; you: string | boolean; doctor: string | boolean; hospital: string | boolean }> = [
  { what: 'Practice results', you: true, doctor: true, hospital: false },
  { what: 'Name and contact details', you: true, doctor: true, hospital: true },
  { what: 'Photos you add of familiar people', you: true, doctor: false, hospital: false },
  { what: 'Camera video in gaze activities', you: 'Stays on your device', doctor: false, hospital: false },
];

const FAQS = [
  [
    'Does Kandela replace my therapy?',
    'No. It adds practice between and alongside your clinic sessions. Keep going to your appointments and follow your care team’s advice.',
  ],
  [
    'Do I need a doctor to use it?',
    'You can create an account yourself. We recommend practising with a doctor’s guidance, and you can link to your doctor at any time with their DocID.',
  ],
  [
    'What do I need at home?',
    'A phone, tablet or computer with an internet connection. On the web there is nothing to install. Gaze activities also need a camera.',
  ],
  ['Can Kandela diagnose an eye condition?', 'No. Scores describe your practice in Kandela. They are not an eye test or a diagnosis.'],
  [
    'What does my doctor see?',
    'Each completed session: the activity, accuracy, reaction time, wrong taps, misses and timeouts, next to your earlier sessions.',
  ],
];

function AccessMark({ value }: { value: string | boolean }) {
  if (typeof value === 'string') return <span>{value}</span>;
  return value ? (
    <>
      <Check aria-hidden className={s.yes} />
      <span className="sr-only">Yes</span>
    </>
  ) : (
    <>
      <Minus aria-hidden className={s.no} />
      <span className="sr-only">No</span>
    </>
  );
}

function Activities({ onOpen }: { onOpen: (familyId: string) => void }) {
  const [index, setIndex] = useState(0);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const family = GAME_FAMILIES[index];

  function onKeyDown(event: React.KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + GAME_FAMILIES.length) % GAME_FAMILIES.length;
    setIndex(next);
    tabs.current[next]?.focus();
  }

  return (
    <section id="activities" className={s.section} aria-labelledby="activities-title">
      <div className={s.wrap}>
        <h2 id="activities-title" className={s.h2}>
          {ALL_MODULE_IDS.length} activities. Your doctor picks yours.
        </h2>
        <p className={s.lead}>Each has its own levels, and settings such as size, speed, colour and contrast.</p>

        <div className={s.stageGrid}>
          <div role="tablist" aria-label="Skills" aria-orientation="vertical" className={s.skills} onKeyDown={onKeyDown}>
            {GAME_FAMILIES.map((item, i) => (
              <button
                key={item.id}
                ref={(node) => {
                  tabs.current[i] = node;
                }}
                type="button"
                role="tab"
                id={`skill-${item.id}`}
                aria-selected={i === index}
                aria-controls="skill-panel"
                tabIndex={i === index ? 0 : -1}
                onClick={() => setIndex(i)}
                className={s.skill}
              >
                {SKILLS[item.id] ?? item.title}
              </button>
            ))}
          </div>

          <div role="tabpanel" id="skill-panel" aria-labelledby={`skill-${family.id}`} className={s.stage}>
            <ActivityScene key={family.id} family={family.id} />
            <ul className={s.games}>
              {family.moduleIds.map((id) => (
                <li key={id}>
                  <strong>{GAME_CATALOG[id].name}</strong>
                  <span>{HOW_TO_PLAY[id].subtitle}</span>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => onOpen(family.id)} className={s.stageBtn}>
              Open in Kandela
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export function LandingSections({
  onSelectFamily,
  onOpenDashboard,
  isAuthenticated,
}: {
  onSelectFamily: (familyId: string) => void;
  onOpenDashboard: () => void;
  isAuthenticated: boolean;
}) {
  return (
    <div className={s.page}>
      <section id="about" className={s.intro} aria-labelledby="about-title">
        <div className={`${s.wrap} ${s.introGrid}`}>
          <h2 id="about-title" className={s.h2}>
            More practice, alongside your therapy.
          </h2>
          <div className={s.introBody}>
            <p>
              Keep going to your clinic. Kandela adds guided practice you can do at home, and your doctor can see how it
              went.
            </p>
            <p className={s.promise}>Kandela adds to clinical therapy. It does not replace it.</p>
          </div>
        </div>
      </section>

      <GazeLine movement="jump" />

      <TryPractice />

      <GazeLine movement="follow" />

      <section id="how-it-works" className={s.section} aria-labelledby="how-title">
        <div className={s.wrap}>
          <h2 id="how-title" className={s.h2}>
            Your clinic guides. You practise at home.
          </h2>
          <ol className={s.steps}>
            <li>
              <div className={s.shot}>
                <div className={s.plan}>
                  <p>Practice plan</p>
                  {[
                    ['Rotatory Wheel', 'Uppercase', true],
                    ['Crowded Search', 'Not assigned', false],
                  ].map(([name, level, on]) => (
                    <div key={String(name)} className={s.planRow}>
                      <span>
                        <strong>{name}</strong>
                        {level}
                      </span>
                      <i aria-hidden className={on ? s.switchOn : s.switchOff} />
                    </div>
                  ))}
                </div>
              </div>
              <h3>At the clinic</h3>
              <p>Your doctor chooses the activities and levels that suit you.</p>
            </li>
            <li>
              <div className={`${s.shot} ${s.shotDark}`}>
                <ActivityScene family="spin_field" />
              </div>
              <h3>At home</h3>
              <p>You open Kandela, do today’s practice and see your result straight away.</p>
            </li>
            <li>
              <div className={s.shot}>
                <div className={s.log}>
                  {[
                    ['20 Dec', 86],
                    ['17 Dec', 83],
                    ['14 Dec', 76],
                  ].map(([day, value]) => (
                    <div key={day}>
                      <span>{day}</span>
                      <i aria-hidden>
                        <b style={{ width: `${value}%` }} />
                      </i>
                      <strong>{value}%</strong>
                    </div>
                  ))}
                  <p>Sample data</p>
                </div>
              </div>
              <h3>Back at the clinic</h3>
              <p>Your doctor reviews your sessions and updates your plan.</p>
            </li>
          </ol>
        </div>
      </section>

      <GazeLine movement="trace" />

      <Activities onOpen={onSelectFamily} />

      <GazeLine movement="settle" />

      <section id="analytics" className={s.doctors} aria-labelledby="doctors-title">
        <div className={s.wrap}>
          <div className={s.split}>
            <h2 id="doctors-title" className={s.h2}>
              Doctors see the practice that happens at home.
            </h2>
            <p className={s.lead}>
              A slow, careful session and a fast, careless one can end with the same score. Kandela keeps speed and each
              kind of error separate, so you can tell them apart.
            </p>
          </div>
          <ProgressPanel />
        </div>
      </section>

      <GazeLine movement="follow" />

      <section id="hospitals" className={s.section} aria-labelledby="hospitals-title">
        <div className={`${s.wrap} ${s.hospitalGrid}`}>
          <div>
            <h2 id="hospitals-title" className={s.h2}>
              Add home practice to the care you already give.
            </h2>
            <p className={s.lead}>For hospitals and clinics with one doctor or many.</p>
            <Link href="/contact?topic=hospital" className={s.textLink}>
              Talk to us about your hospital
            </Link>
          </div>
          <dl className={s.points}>
            {HOSPITAL_POINTS.map(([title, body]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <GazeLine movement="settle" />

      <section id="security" className={s.access} aria-labelledby="access-title">
        <div className={s.wrap}>
          <h2 id="access-title" className={s.h2}>
            Who can see what.
          </h2>
          <div className={s.tableWrap}>
            <table>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Information</span>
                  </th>
                  <th scope="col">You</th>
                  <th scope="col">Your doctor</th>
                  <th scope="col">Hospital admin</th>
                </tr>
              </thead>
              <tbody>
                {ACCESS.map((row) => (
                  <tr key={row.what}>
                    <th scope="row">{row.what}</th>
                    <td>
                      <AccessMark value={row.you} />
                    </td>
                    <td>
                      <AccessMark value={row.doctor} />
                    </td>
                    <td>
                      <AccessMark value={row.hospital} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={s.accessNote}>
            We do not sell your information or show advertising.{' '}
            <Link href="/privacy" className={s.textLink}>
              Read the privacy policy
            </Link>
          </p>
        </div>
      </section>

      <GazeLine movement="jump" />

      <section id="faq" className={s.section} aria-labelledby="faq-title">
        <div className={`${s.wrap} ${s.faqGrid}`}>
          <div>
            <h2 id="faq-title" className={s.h2}>
              Questions people ask first.
            </h2>
            <p className={s.lead}>
              Need something else?{' '}
              <Link href="/contact" className={s.textLink}>
                Contact us
              </Link>
            </p>
          </div>
          <div className={s.faqs}>
            {FAQS.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <ChevronDown aria-hidden />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <GazeLine movement="trace" />

      <section id="access" className={s.closing} aria-labelledby="closing-title">
        <span aria-hidden className={s.beam} />
        <div className={s.wrap}>
          <h2 id="closing-title" className={s.display}>
            A little more practice, <span className={s.accent}>every day you can.</span>
          </h2>
          <div className={s.closingActions}>
            {isAuthenticated ? (
              <button type="button" onClick={onOpenDashboard} className={s.mainBtn}>
                Open Dashboard
              </button>
            ) : (
              <>
                <Link href="/signup" className={s.mainBtn}>
                  Create an account
                </Link>
                <Link href="/login" className={s.quietBtn}>
                  Doctor or hospital sign in
                </Link>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
