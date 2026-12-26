import { DEFAULT_PHONE_COUNTRY_CODE } from './profile-options';

/**
 * Phone numbers are stored as + followed by the country code and number, without spaces (E.164).
 * People may type them the way they normally write them; `normalizePhoneInput` does the conversion.
 */
const INTERNATIONAL = /^\+[1-9]\d{7,14}$/;
const INDIAN = /^\+91[1-9]\d{9}$/;

/** Shown to people, so it says what to type and not the name of the format. */
export const PHONE_ERROR_MESSAGE =
  'Enter a 10-digit phone number. For a number outside India, start with + and the country code';

export function isE164Phone(value: string | null | undefined): boolean {
  if (value == null) return false;
  const phone = value.trim();
  return phone.startsWith('+91') ? INDIAN.test(phone) : INTERNATIONAL.test(phone);
}

/**
 * Blank → null. Accepts spaces, dashes, dots and brackets. A 10-digit number, with or without a
 * leading 0 or 91, is taken as Indian. Anything else is returned as typed, for `isE164Phone` to refuse.
 */
export function normalizePhoneInput(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const compact = trimmed.replace(/[\s().-]/g, '');
  if (/^\+\d+$/.test(compact)) return compact;
  if (/^00[1-9]\d+$/.test(compact)) return `+${compact.slice(2)}`;
  const indian = /^(?:0|91)?([1-9]\d{9})$/.exec(compact);
  return indian ? `${DEFAULT_PHONE_COUNTRY_CODE}${indian[1]}` : trimmed;
}
