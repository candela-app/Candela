/** Sends only the page and the error type. Messages can contain personal details. Never throws. */
export function reportError(error: Error): void {
  // Plain fetch: a crash report must not trigger sign-in refreshes or retries.
  void fetch('/api/client-errors', {
    method: 'POST',
    credentials: 'include',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ page: window.location.pathname.slice(0, 200), name: (error.name || 'Error').slice(0, 60) }),
  }).catch(() => undefined);
}
