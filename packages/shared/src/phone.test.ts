import { describe, expect, it } from 'vitest';
import { isE164Phone, normalizePhoneInput } from './phone';

describe('phone numbers', () => {
  it.each(['+919876543210', '+14155552671', '+442071838750'])('accepts %s', (value) => {
    expect(isE164Phone(value)).toBe(true);
  });

  it.each(['9876543210', '+0123', '+91 98765 43210', '', null, '+123', '+91987654321', '+9198765432101'])(
    'refuses %s',
    (value) => {
      expect(isE164Phone(value)).toBe(false);
    },
  );

  it.each([
    '8464916478',
    ' 84649 16478 ',
    '84649-16478',
    '08464916478',
    '918464916478',
    '+918464916478',
    '+91 84649 16478',
    '00918464916478',
  ])('saves %s as one Indian number', (value) => {
    expect(normalizePhoneInput(value)).toBe('+918464916478');
  });

  it('keeps numbers from other countries', () => {
    expect(normalizePhoneInput('+1 (415) 555-2671')).toBe('+14155552671');
    expect(normalizePhoneInput('0044 20 7183 8750')).toBe('+442071838750');
  });

  it('clears blanks', () => {
    expect(normalizePhoneInput('')).toBeNull();
    expect(normalizePhoneInput('  ')).toBeNull();
    expect(normalizePhoneInput(null)).toBeNull();
  });

  it.each(['12345', '846491647', '84649164789', 'call me', '+84649x16478'])('does not repair %s', (value) => {
    expect(isE164Phone(normalizePhoneInput(value))).toBe(false);
  });
});
