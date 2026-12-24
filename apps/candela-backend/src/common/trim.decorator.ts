import { Transform } from 'class-transformer';

/** Trims text before validation, so a value made only of spaces counts as empty. */
export function Trim(): PropertyDecorator {
  return Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
}
