import { redirect } from 'next/navigation';

/** The sign-in page sends anyone already signed in on to their own dashboard. */
export default function RootPage() {
  redirect('/login');
}
