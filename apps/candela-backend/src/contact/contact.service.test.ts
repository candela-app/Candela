import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MailPayload } from '../mail/mail.service';
import { ContactMessageDto } from './contact.dto';
import { ContactService, MAX_PER_DAY, MAX_PER_SENDER_PER_HOUR } from './contact.service';

const send = vi.fn(async (_mail: MailPayload) => true);
const message = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  topic: 'hospital' as const,
  message: 'We run a clinic.\nCan we try <b>Kandela</b>?',
};

function build(env: Record<string, string> = { CONTACT_INBOX_EMAIL: 'team@example.com', MAIL_FROM: 'noreply@example.com' }) {
  return new ContactService({ get: (key: string) => env[key] } as never, { send } as never);
}

beforeEach(() => {
  send.mockClear();
  send.mockResolvedValue(true);
});
afterEach(() => vi.useRealTimers());

describe('contact form', () => {
  it('emails the inbox and lets a reply go to the sender', async () => {
    await expect(build().send(message)).resolves.toEqual({ ok: true });
    const mail = send.mock.calls[0][0];
    expect(mail.to).toBe('team@example.com');
    expect(mail.replyTo).toBe('asha@example.com');
    expect(mail.subject).toBe('Contact form: Hospital or clinic (Asha Rao)');
    expect(mail.html).toContain('&lt;b&gt;Kandela&lt;/b&gt;');
    expect(mail.text).not.toContain('do not reply');
  });

  it('uses the sending address when no inbox is set', async () => {
    await build({ MAIL_FROM: 'noreply@example.com' }).send(message);
    expect(send.mock.calls[0][0].to).toBe('noreply@example.com');
  });

  it('reports a failure, and does not count it against the sender', async () => {
    const service = build();
    send.mockResolvedValue(false);
    for (let i = 0; i <= MAX_PER_SENDER_PER_HOUR; i += 1) {
      await expect(service.send(message)).rejects.toMatchObject({ status: 503 });
    }
    send.mockRejectedValue(new Error('smtp'));
    await expect(service.send(message)).rejects.toThrow();
    send.mockResolvedValue(true);
    await expect(service.send(message)).resolves.toEqual({ ok: true });
  });

  it('limits one sender for an hour, whatever the letter case', async () => {
    vi.useFakeTimers();
    const service = build();
    for (let i = 0; i < MAX_PER_SENDER_PER_HOUR; i += 1) await service.send(message);
    await expect(service.send({ ...message, email: 'ASHA@example.com' })).rejects.toMatchObject({ status: 429 });
    await expect(service.send({ ...message, email: 'other@example.com' })).resolves.toEqual({ ok: true });
    vi.advanceTimersByTime(61 * 60 * 1000);
    await expect(service.send(message)).resolves.toEqual({ ok: true });
  });

  it('limits the daily total', async () => {
    const service = build();
    for (let i = 0; i < MAX_PER_DAY; i += 1) await service.send({ ...message, email: `p${i}@example.com` });
    await expect(service.send(message)).rejects.toMatchObject({ status: 429 });
  });

  it('quietly drops messages from automated form fillers', async () => {
    await expect(build().send({ ...message, website: 'spam.example' })).resolves.toEqual({ ok: true });
    expect(send).not.toHaveBeenCalled();
  });

  it('checks every field', async () => {
    const invalid = plainToInstance(ContactMessageDto, { name: '  ', email: 'nope', topic: 'toString', message: 'short' });
    expect((await validate(invalid)).map((e) => e.property).sort()).toEqual(['email', 'message', 'name', 'topic']);
    expect(await validate(plainToInstance(ContactMessageDto, message))).toEqual([]);
  });
});
