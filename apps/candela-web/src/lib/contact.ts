/** The backend answered but did not accept the message. Its text is safe to show. */
export class ContactError extends Error {
  constructor(message: string) {
    super(message);
    // The compiler targets ES5, where a subclass of Error loses its prototype.
    Object.setPrototypeOf(this, ContactError.prototype);
  }
}

export async function sendContactMessage(message: Record<string, unknown>): Promise<void> {
  const res = await fetch('/api/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(message),
  });
  if (res.ok) return;

  const body = (await res.json().catch(() => null)) as { message?: string | string[] } | null;
  const text = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
  throw new ContactError(
    text ||
      (res.status === 429 || res.status >= 500
        ? 'Kandela is busy or starting up. Please wait a moment and try again. Your message is still here.'
        : 'We could not send your message. Please try again. Your message is still here.'),
  );
}
