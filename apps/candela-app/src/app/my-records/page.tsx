import { redirect } from 'next/navigation';

/** Older links open Hospital records here. It is now a page of the dashboard. */
export default function MyRecordsPage() {
  redirect('/dashboard?page=records');
}
