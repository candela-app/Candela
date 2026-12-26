import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { PHONE_ERROR_MESSAGE } from '@candela/shared';
import { describe, expect, it } from 'vitest';
import { SignupDto } from './dto';

const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const read = (value: object) => pipe.transform(value, { type: 'body', metatype: SignupDto });
const form = { name: 'Asha', phone: '84649 16478', email: 'asha@example.com', password: 'long enough' };

describe('sign-up form', () => {
  it('accepts a phone number without a country code and passes on the stored format', async () => {
    expect((await read(form)).phone).toBe('+918464916478');
  });

  it('explains problems in plain words', async () => {
    const messages = async (value: object) =>
      read(value).then(
        () => [],
        (err) => err.getResponse().message,
      );
    expect(await messages({ ...form, phone: '12345' })).toEqual([PHONE_ERROR_MESSAGE]);
    expect(await messages({ ...form, phone: '' })).toEqual([PHONE_ERROR_MESSAGE]);
    expect(await messages({ ...form, password: 'short' })).toEqual(['Use at least 8 characters for the password']);
    expect(await messages({ ...form, email: 'asha' })).toEqual(['Enter a valid email address']);
  });
});
