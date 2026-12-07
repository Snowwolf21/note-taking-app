import { randomBytes } from 'node:crypto';
import { db } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { sendPasswordChangedEmail } from '@/lib/email';
import type { AuthOAuthProvider } from './auth-oauth-config';
import { logger } from './logger';
import { DEFAULT_COLOR_THEME } from './themes';

interface ProviderIdentity {
  provider: AuthOAuthProvider;
  subject: string;
  /** An address the provider has verified. */
  email: string;
  name?: string | null;
}

const randomPasswordHash = () => hashPassword(randomBytes(48).toString('base64url'));

/**
 * Finds or creates the account for a provider sign-in.
 *
 * An existing account with the same email is linked. When its email was never verified, whoever registered
 * it may not own the address, so the provider's verified owner takes it over: the password is replaced, every
 * session and outstanding code is revoked, and the address is notified.
 */
export async function signInWithProviderIdentity(identity: ProviderIdentity) {
  const provider = identity.provider.toUpperCase();
  const email = identity.email.trim().toLowerCase();
  const name = identity.name?.trim().slice(0, 100) || null;
  const existingIdentity = await db.oAuthIdentity.findUnique({
    where: { provider_subject: { provider, subject: identity.subject } },
    include: { user: true },
  });
  if (existingIdentity) return existingIdentity.user;

  const existingUser = await db.user.findUnique({ where: { email } });
  const takeOver = Boolean(existingUser && !existingUser.emailVerifiedAt);
  const now = new Date();
  const replacementHash = takeOver ? await randomPasswordHash() : null;

  const user = await db.$transaction(async (tx) => {
    let account = existingUser;
    if (!account) {
      account = await tx.user.create({ data: { email, name, passwordHash: await randomPasswordHash(), emailVerifiedAt: now, colorTheme: DEFAULT_COLOR_THEME } });
    } else if (replacementHash) {
      const userId = account.id;
      await tx.authSession.deleteMany({ where: { userId } });
      await tx.usedRefreshToken.deleteMany({ where: { userId } });
      await tx.passwordResetToken.deleteMany({ where: { OR: [{ userId }, { email }] } });
      await tx.emailVerificationCode.deleteMany({ where: { userId } });
      account = await tx.user.update({ where: { id: userId }, data: { passwordHash: replacementHash, emailVerifiedAt: now } });
    }
    await tx.oAuthIdentity.create({ data: { provider, subject: identity.subject, userId: account.id } });
    return account;
  });

  if (takeOver) {
    await sendPasswordChangedEmail(email, { reason: 'replaced-by-sign-in', at: now, provider: identity.provider })
      .catch((error) => logger.error('Password change notice failed', error));
  }
  return user;
}
