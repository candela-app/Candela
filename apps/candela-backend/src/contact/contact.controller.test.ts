import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { IS_PUBLIC_KEY } from '../common/decorators';
import { ContactController } from './contact.controller';

describe('ContactController', () => {
  it('accepts messages from people who are not signed in', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, ContactController)).toBe(true);
  });
});
