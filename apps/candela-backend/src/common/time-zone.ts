import { BadRequestException } from '@nestjs/common';
import { assertStrictIanaTimeZone } from '@candela/shared';

export function readTimeZone(raw?: string): string {
  try {
    return assertStrictIanaTimeZone(raw);
  } catch {
    throw new BadRequestException('Unknown time zone');
  }
}
