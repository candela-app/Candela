import type { Metadata } from 'next';
import Link from 'next/link';
import { Detail, LegalPage, type LegalSection } from '@/components/legal/LegalPage';

export const metadata: Metadata = {
  title: 'Privacy Policy | Kandela',
  description: 'What Kandela collects, why, who can see it and the choices you have.',
};

const SECTIONS: LegalSection[] = [
  {
    id: 'who-we-are',
    title: 'Who we are',
    content: (
      <>
        <p>
          Kandela is run by <Detail name="companyName" label="company legal name" />,{' '}
          <Detail name="address" label="registered address" />. In this policy, “we” means that company and “Kandela”
          means our website and apps.
        </p>
        <p>
          If a hospital or clinic gave you your account, it decides which activities you do and what it records about
          your care. We store and process that information for it. You can contact the hospital or us about your
          information.
        </p>
      </>
    ),
  },
  {
    id: 'what-we-collect',
    title: 'What we collect',
    content: (
      <ul>
        <li>
          <strong>Account details:</strong> your name, email address, phone number and password. The password is stored
          only in a scrambled (hashed) form. If you use Google to sign in, we receive your name, email address and Google
          account number.
        </li>
        <li>
          <strong>Patient profile, if you fill it in:</strong> date of birth, gender, preferred language, city, state,
          country, photo, and a guardian’s name, phone number and relationship to you.
        </li>
        <li>
          <strong>Doctor and hospital profile:</strong> title, specialisation, qualifications, experience, registration
          number and photo for doctors; contact details, address, website, licence number and logo for hospitals.
        </li>
        <li>
          <strong>Practice results:</strong> the activity and level, its settings, date, length, correct responses, wrong
          taps, misses, timeouts and reaction times.
        </li>
        <li>
          <strong>Care information:</strong> your doctor and hospital, the activities assigned to you, and changes of
          doctor.
        </li>
        <li>
          <strong>Results from other devices:</strong> if your hospital uses this feature, the condition it is treating
          and the measurements and notes your care team enters.
        </li>
        <li>
          <strong>Photos of familiar people:</strong> photos and labels you choose to add for the Familiar Faces activity.
        </li>
        <li>
          <strong>Messages you send us:</strong> the name, email address and message you enter on the Contact us page.
        </li>
        <li>
          <strong>Security records:</strong> sign-in sessions and a history of important changes made by administrators,
          which doctor opened a patient’s record and when, and the date you agreed to this policy (with the name of the
          parent or guardian who agreed for a patient). If we call you, we keep the date and a short note.
        </li>
      </ul>
    ),
  },
  {
    id: 'camera',
    title: 'Camera',
    content: (
      <p>
        Gaze activities use your camera to estimate where you are looking. Your browser or device asks for permission
        first. The video is processed on your device. We do not record it, store it or receive it. The camera stops when you leave the activity.
      </p>
    ),
  },
  {
    id: 'why',
    title: 'Why we use it',
    content: (
      <>
        <ul>
          <li>To give you an account and keep it secure.</li>
          <li>To run the activities your doctor assigns, or that you choose.</li>
          <li>To show you and your care team your progress.</li>
          <li>To send emails you need, such as invitations, password resets and requests to change doctor.</li>
          <li>To send practice reminders by email, if you turn them on.</li>
          <li>To answer messages you send us.</li>
          <li>To call you about your account and the service, such as maintenance, unless you ask us not to.</li>
          <li>To fix problems, prevent misuse and meet legal duties.</li>
        </ul>
        <p>
          We use health-related information with your consent, or because your hospital needs it for your care. We do not
          sell personal information or use it for advertising.
        </p>
      </>
    ),
  },
  {
    id: 'who-can-see',
    title: 'Who can see it',
    content: (
      <>
        <ul>
          <li>
            <strong>You</strong> can see your own profile, results and assigned activities.
          </li>
          <li>
            <strong>Your doctor</strong> can see your profile and results while you are assigned to them. The Privacy
            page in your account lists which doctors opened your record, and when.
          </li>
          <li>
            <strong>Your hospital’s administrators</strong> can see its patient list, contact details and which doctor
            each patient has.
          </li>
          <li>
            <strong>Kandela administrators</strong> may need access to support the service. Emergency actions they take
            for a hospital need a written reason and are recorded. They can see your contact details, your hospital and
            doctor, your trial dates and when you last practised, so that they can call you about your account and the
            service. For a child, they call the parent or guardian. To stop calls, tell us when we call or write to us.
          </li>
        </ul>
        <p>
          We use service companies to store information and send emails for us, and some of them may work outside India.
          We may also share information when the law requires it.
        </p>
      </>
    ),
  },
  {
    id: 'cookies',
    title: 'Cookies and storage on your device',
    content: (
      <p>
        We use two cookies to keep you signed in. They last up to 14 days and are removed when you sign out. Your browser
        also remembers small preferences, such as whether the menu is open, and for doctors, recently viewed patients. If
        a practice result cannot be sent, it stays in your browser until it can. We
        do not use advertising or visitor-tracking cookies.
      </p>
    ),
  },
  {
    id: 'children',
    title: 'Children',
    content: (
      <p>
        A parent or legal guardian must agree before a child under 18 uses Kandela, and an adult should manage the
        account and supervise practice. Hospitals must obtain this consent before adding a child. If you believe a child
        was added without consent, contact us and we will look into it.
      </p>
    ),
  },
  {
    id: 'other-people',
    title: 'Photos of other people',
    content: (
      <p>
        Only add a photo if the person in it agrees or, for a child, their parent or guardian agrees. The photos are
        private to the patient’s account and used only in the Familiar Faces activity. You can delete them there at any
        time.
      </p>
    ),
  },
  {
    id: 'how-long',
    title: 'How long we keep it',
    content: (
      <p>
        We keep your information while your account is open or your hospital needs it as part of your care record. When
        you ask us to delete it, we delete it unless the law, or your hospital’s duty to keep medical records, requires
        us to keep some of it. We will tell you if that applies.
      </p>
    ),
  },
  {
    id: 'security',
    title: 'How we protect it',
    content: (
      <p>
        Connections to Kandela are encrypted, access depends on each person’s role, photos open only through short-lived
        links, and repeated failed sign-ins are blocked for a time. No system is completely secure. If a breach affects
        your information, we will tell you and the authorities as the law requires.
      </p>
    ),
  },
  {
    id: 'your-choices',
    title: 'Your choices',
    content: (
      <>
        <p>You can ask us to:</p>
        <ul>
          <li>give you a summary of the information we hold about you;</li>
          <li>correct or update it;</li>
          <li>delete it or close your account;</li>
          <li>stop using information you agreed to share (some features may then stop working);</li>
          <li>record someone who can act for you if you die or cannot act yourself.</li>
        </ul>
        <p>
          You can edit most profile details yourself. For anything else, write to{' '}
          <Detail name="contactEmail" label="contact email" />. We may need to confirm who you are first.
        </p>
      </>
    ),
  },
  {
    id: 'complaints',
    title: 'Complaints',
    content: (
      <p>
        Contact our grievance officer, <Detail name="grievanceContact" label="name and contact" />. If you are not
        satisfied with the answer, you may have the right to complain to the Data Protection Board of India.
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    content: (
      <p>
        We will post changes here with a new date. If a change is important, we will tell you by email or in Kandela
        before it applies. See also our{' '}
        <Link href="/terms" className="font-semibold text-shell-blue hover:underline">
          Terms of Use
        </Link>
        .
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      summary={[
        'We collect what is needed to run your practice and show progress to you and your care team.',
        'Camera video stays on your device. We never receive it.',
        'We do not sell your information or show you advertising.',
        'You can ask to see, correct or delete your information.',
      ]}
      sections={SECTIONS}
    />
  );
}
