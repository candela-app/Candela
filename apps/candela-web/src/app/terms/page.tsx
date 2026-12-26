import type { Metadata } from 'next';
import Link from 'next/link';
import { Detail, LegalPage, type LegalSection } from '@/components/legal/LegalPage';

export const metadata: Metadata = {
  title: 'Terms of Use | Kandela',
  description: 'The rules for using Kandela, including its medical and safety limits.',
};

const SECTIONS: LegalSection[] = [
  {
    id: 'agreement',
    title: 'About these terms',
    content: (
      <p>
        These terms are an agreement between you and <Detail name="companyName" label="company legal name" /> (“we”) for
        using the Kandela website and apps. If you do not agree, please do not use Kandela. If you accept for a hospital
        or clinic, you confirm that you are allowed to do so.
      </p>
    ),
  },
  {
    id: 'service',
    title: 'What Kandela does',
    content: (
      <p>
        Kandela provides visual and cognitive activities for extra practice at home or in a clinic. Doctors can choose
        activities for their patients and review the results. It adds to clinical therapy and does not replace it.
      </p>
    ),
  },
  {
    id: 'medical',
    title: 'Medical disclaimer',
    content: (
      <>
        <ul>
          <li>Kandela does not diagnose any condition and does not give medical advice.</li>
          <li>Keep attending your appointments and following your care team’s advice.</li>
          <li>We do not promise that practice will improve vision or any other condition.</li>
          <li>Scores and charts describe practice in Kandela. They are not a clinical eye test.</li>
          <li>Doctors remain responsible for their own clinical decisions.</li>
        </ul>
        <p>
          <strong>Kandela is not for emergencies.</strong> If your vision changes suddenly, or you have eye pain, new
          weakness or trouble speaking, get emergency medical help.
        </p>
      </>
    ),
  },
  {
    id: 'safety',
    title: 'Using the activities safely',
    content: (
      <ul>
        <li>
          Some activities have moving, flashing or high-contrast images. If you have ever had a seizure or are sensitive
          to flashing light, ask your doctor before you start.
        </li>
        <li>
          Stop if you feel dizzy, sick or unwell, or have a headache or sore eyes. Speak to your doctor if it continues.
        </li>
        <li>Sit comfortably in a lit room and take breaks.</li>
        <li>An adult should supervise children, and anyone who may need help.</li>
      </ul>
    ),
  },
  {
    id: 'accounts',
    title: 'Your account',
    content: (
      <ul>
        <li>You must be 18 or over to open an account yourself. A parent or guardian must agree and manage it for a child.</li>
        <li>Give correct details and keep your password private.</li>
        <li>Sign out on shared devices, and tell us if you think someone else has used your account.</li>
      </ul>
    ),
  },
  {
    id: 'hospitals',
    title: 'Hospitals and doctors',
    content: (
      <>
        <p>Hospitals and doctors who use Kandela agree to:</p>
        <ul>
          <li>hold the licences and qualifications their work requires;</li>
          <li>get the consent the law requires before adding a patient, including a guardian’s consent for a child;</li>
          <li>give access only to people who need it, and remove it when they leave;</li>
          <li>decide whether each activity is suitable for each patient;</li>
          <li>keep their own medical records as the law requires.</li>
        </ul>
        <p>
          Hospitals and doctors are independent of us. We do not supervise their care or guarantee their qualifications.
        </p>
      </>
    ),
  },
  {
    id: 'rules',
    title: 'What is not allowed',
    content: (
      <ul>
        <li>Looking at, or trying to reach, information you are not allowed to see.</li>
        <li>Sharing accounts or pretending to be someone else.</li>
        <li>Uploading photos without the agreement of the people in them, or anything unlawful.</li>
        <li>Disrupting Kandela, avoiding its security, or collecting its data with automated tools.</li>
        <li>Copying or reselling Kandela without our written permission.</li>
      </ul>
    ),
  },
  {
    id: 'content',
    title: 'Ownership',
    content: (
      <p>
        We own Kandela’s software, design and activities, or have permission to use them. Your information and photos
        remain yours. You allow us to store and show them only as needed to provide Kandela.
      </p>
    ),
  },
  {
    id: 'price',
    title: 'Price',
    content: (
      <p>
        We do not take payments through Kandela at present. If that changes, we will show the price and ask for your
        agreement before you pay anything. A hospital may charge separately for its own services.
      </p>
    ),
  },
  {
    id: 'availability',
    title: 'Availability and ending access',
    content: (
      <>
        <p>
          We try to keep Kandela running, but it may sometimes be unavailable, and features may change. You can stop
          using it at any time and ask us to close your account.
        </p>
        <p>
          We may suspend an account that breaks these terms or puts others at risk. Where we can, we will give notice and
          a reason. A hospital can end a doctor’s access to that hospital.
        </p>
      </>
    ),
  },
  {
    id: 'liability',
    title: 'Our responsibility',
    content: (
      <p>
        As far as the law allows, Kandela is provided as it is, and we are not responsible for clinical decisions made by
        others, or for indirect losses. Nothing in these terms removes responsibility that the law does not let us
        remove, or your rights as a consumer.
      </p>
    ),
  },
  {
    id: 'law',
    title: 'Law and disputes',
    content: (
      <p>
        Indian law applies to these terms. Please contact us first so we can try to solve the problem. Otherwise the
        courts of <Detail name="courtsCity" label="city" /> will decide, unless consumer law gives you another choice.
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'Changes and contact',
    content: (
      <>
        <p>
          We will post changes here with a new date, and tell you by email or in Kandela before an important change
          applies. Our{' '}
          <Link href="/privacy" className="font-semibold text-shell-blue hover:underline">
            Privacy Policy
          </Link>{' '}
          explains how we handle your information.
        </p>
        <p>
          Questions? Write to <Detail name="contactEmail" label="contact email" />.
        </p>
      </>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Use"
      summary={[
        'Kandela adds extra practice to your clinical therapy. It does not replace it.',
        'It does not diagnose conditions or promise results.',
        'Stop and ask your doctor if an activity makes you feel unwell.',
        'Keep your account private, and respect other people’s information.',
      ]}
      sections={SECTIONS}
    />
  );
}
