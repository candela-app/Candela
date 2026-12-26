import type { Metadata } from 'next';
import { ContactPage } from '@/components/contact/ContactPage';

export const metadata: Metadata = {
  title: 'Contact us | Kandela',
  description: 'Send the Kandela team a question about practice at home, your clinic or a problem with the app.',
};

export default function Page() {
  return <ContactPage />;
}
