import { describe, expect, it } from 'vitest';
import { newPasswordProblem, newPasswordSchema } from './password-policy';

describe('the password policy', () => {
  it.each([
    ['', 'Password is required.'],
    ['short12', 'Password must be at least 8 characters.'],
    ['a'.repeat(73), expect.stringContaining('at most 72')],
    // 24 three-byte characters are 72 bytes, 25 are 75.
    ['€'.repeat(25), expect.stringContaining('at most 72')],
  ])('refuses %j', (password, message) => {
    expect(newPasswordProblem(password)).toEqual(message);
    expect(newPasswordSchema.safeParse(password).success).toBe(false);
  });

  it.each(['eight888', 'a'.repeat(72), '€'.repeat(24), '🔑🔑🔑🔑🔑🔑🔑🔑'])('accepts %j', (password) => {
    expect(newPasswordProblem(password)).toBeUndefined();
    expect(newPasswordSchema.safeParse(password).success).toBe(true);
  });
});
