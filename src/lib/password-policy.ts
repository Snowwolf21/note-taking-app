import { z } from 'zod';

export const PASSWORD_MIN_LENGTH = 8;
/** bcrypt reads only the first 72 bytes, so anything after them would silently not count. */
export const PASSWORD_MAX_BYTES = 72;

/** What is wrong with a new password, in words for its owner; undefined when it is acceptable. */
export function newPasswordProblem(password: string): string | undefined {
  if (!password) return 'Password is required.';
  if ([...password].length < PASSWORD_MIN_LENGTH) return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return `Password is too long: use at most ${PASSWORD_MAX_BYTES} letters or digits (fewer with emoji or accents).`;
  }
  return undefined;
}

/** Validates a password being set, with the same rule and messages the forms show. */
export const newPasswordSchema = z.string().superRefine((password, context) => {
  const problem = newPasswordProblem(password);
  if (problem) context.addIssue({ code: 'custom', message: problem });
});
