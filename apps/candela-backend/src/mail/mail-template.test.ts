import { describe, expect, it } from 'vitest';
import { hoursLabel, mailLink, renderMail } from './mail-template';

const config = (values: Record<string, string>) => ({ get: (key: string) => values[key] });

describe('mail links', () => {
  it('uses FRONTEND_URL without a doubled slash', () => {
    expect(mailLink(config({ FRONTEND_URL: 'https://app.example/' }), '/reset-password', 'abc')).toBe(
      'https://app.example/reset-password?token=abc',
    );
  });

  it('prefers MAIL_LINK_BASE_URL and ignores a blank one', () => {
    const FRONTEND_URL = 'http://localhost:3000';
    expect(mailLink(config({ FRONTEND_URL, MAIL_LINK_BASE_URL: 'https://live.example' }), '/x', 't')).toBe(
      'https://live.example/x?token=t',
    );
    expect(mailLink(config({ FRONTEND_URL, MAIL_LINK_BASE_URL: ' ' }), '/x', 't')).toBe(
      'http://localhost:3000/x?token=t',
    );
  });

  it('describes expiry times', () => {
    expect([1, 24, 72].map(hoursLabel)).toEqual(['1 hour', '24 hours', '3 days']);
  });
});

describe('renderMail', () => {
  const url = 'https://app.example/docid/confirm?token=abc';

  it('escapes names and includes the link as a button and as plain text', () => {
    const { html, text } = renderMail(config({ FRONTEND_URL: 'https://app.example' }), {
      preview: 'p',
      heading: 'Hi',
      greeting: 'Hello <img src=x onerror=alert(1)>,',
      paragraphs: ['Body'],
      details: [{ label: 'Hospital', value: 'A & "B" <b>' }],
      action: { label: 'Open', url },
    });
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('A &amp; &quot;B&quot; &lt;b&gt;');
    expect(html.split(url)).toHaveLength(3);
    expect(html.split(`href="${url}"`)).toHaveLength(2);
    expect(text).toContain(`Open:\n${url}`);
  });

  it('leaves out the logo picture when the website is not public', () => {
    const { html } = renderMail(config({ FRONTEND_URL: 'http://localhost:3000' }), {
      preview: 'p',
      heading: 'Hi',
      paragraphs: ['Body'],
    });
    expect(html).not.toContain('<img');
    expect(html).not.toContain('Button not working');
  });
});
