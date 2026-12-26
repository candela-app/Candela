/**
 * Facts only the business can supply. While any is null the pages show a "Draft" notice.
 * Fill them in after a lawyer has reviewed the text, then set EFFECTIVE_DATE.
 */
export const LEGAL_DETAILS: Record<
  'companyName' | 'address' | 'contactEmail' | 'grievanceContact' | 'courtsCity' | 'effectiveDate',
  string | null
> = {
  companyName: null,
  address: null,
  contactEmail: null,
  grievanceContact: null,
  courtsCity: null,
  effectiveDate: null,
};

export const LEGAL_IS_DRAFT = Object.values(LEGAL_DETAILS).some((value) => value === null);
