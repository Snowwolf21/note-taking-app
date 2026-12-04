/**
 * The signed-in user could not be looked up, for example because the database is down.
 * It is not the same as being signed out: treating it as a guest would put a user's writes in a guest's notes.
 */
export class AuthUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super('Could not check the current session.', options);
    this.name = 'AuthUnavailableError';
  }
}
