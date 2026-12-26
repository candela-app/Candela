/**
 * Version of the consent wording people agreed to. Raise it when the Privacy Policy, the Terms or
 * the wording on the consent screen changes in a way that matters: everyone is then asked again.
 */
export const CONSENT_VERSION = '2026-12-26';

/** `staff` covers doctors and hospital administrators. */
export type ConsentGivenBy = 'self' | 'guardian' | 'staff';

export interface ConsentStatus {
  required: boolean;
  version: string;
  /** A patient without a phone number must add one before continuing. */
  phoneRequired: boolean;
  /** A patient without a date of birth must add one first: it decides who may agree. */
  birthDateRequired: boolean;
  /** The patient is under 18, so only a parent or guardian can agree. */
  guardianRequired: boolean;
}

export interface GiveConsentRequest {
  version: string;
  givenBy: ConsentGivenBy;
  guardianName?: string;
  guardianRelationship?: string;
}

export interface SupportCallsSetting {
  allowed: boolean;
}
