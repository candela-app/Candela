import { describe, expect, it } from 'vitest';
import { detectImageType } from './profile-media.service';

describe('detectImageType', () => {
  it('recognises real image signatures', () => {
    expect(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(detectImageType(Buffer.from('89504e470d0a1a0a00', 'hex'))).toBe('image/png');
    expect(detectImageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1'))).toBe('image/webp');
  });

  it('rejects text and truncated files whatever they are called', () => {
    expect(detectImageType(Buffer.from('hello'))).toBeNull();
    expect(detectImageType(Buffer.from([0x89, 0x50]))).toBeNull();
  });
});
