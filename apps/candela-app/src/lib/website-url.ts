/** The public website (home, contact, privacy, terms) runs at its own address. */
export const WEBSITE_URL = (process.env.NEXT_PUBLIC_WEBSITE_URL || 'http://localhost:3002').replace(/\/+$/, '');
