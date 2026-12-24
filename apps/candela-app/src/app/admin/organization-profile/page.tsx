import { redirect } from 'next/navigation';

/** The form now lives in the admin panel. Kept so existing links still work. */
export default function AdminOrganizationProfilePage() {
  redirect('/admin?section=organization');
}
