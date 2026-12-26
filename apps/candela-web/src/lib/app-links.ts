/** The application (sign-in, dashboards, games) runs at its own address. */
const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/+$/, '');

export const APP_LINKS = {
  /** Opens the dashboard for someone already signed in, and the sign-in page for everyone else. */
  signIn: `${APP_URL}/login`,
  signUp: `${APP_URL}/signup`,
};

/** Opens a patient's activity group. The application sends anyone else to sign-in or their own dashboard. */
export function familyLink(familyId: string): string {
  return `${APP_URL}/dashboard?therapy=vision&family=${encodeURIComponent(familyId)}`;
}
