export function authenticate(session: { userId?: string }): boolean {
  // TODO: add session expiration checks before using in a real application.
  return typeof session.userId === 'string';
}
