import { PHONE_ERROR_MESSAGE, isE164Phone, normalizePhoneInput } from '@candela/shared';
import { Transform } from 'class-transformer';
import { registerDecorator, ValidationOptions } from 'class-validator';

/**
 * Accepts a phone number as people type it and passes it on in the stored format.
 * Allows null/undefined when combined with @IsOptional / @ValidateIf.
 */
export function IsE164Phone(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    Transform(({ value }) => (typeof value === 'string' ? normalizePhoneInput(value) ?? '' : value))(object, propertyName);
    registerDecorator({
      name: 'isE164Phone',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          if (value === null || value === undefined) return true;
          return typeof value === 'string' && isE164Phone(value);
        },
        defaultMessage: () => PHONE_ERROR_MESSAGE,
      },
    });
  };
}
