/**
 * Email delivery utility for transactional authentication messages.
 */

export interface SendEmailResult {
  success: boolean;
  error?: string;
}

/**
 * Dispatches a 6-digit password reset verification PIN.
 * - In non-production environments: Logs code clearly to console for easy developer testing.
 * - In production: Uses configured transactional email provider (Resend API) or returns a clean configuration error.
 */
export async function sendPasswordResetEmail(email: string, code: string): Promise<SendEmailResult> {
  const isProduction = process.env.NODE_ENV === 'production';
  const resendApiKey = process.env.RESEND_API_KEY;

  // Development and test environments: always log for local testing
  if (!isProduction) {
    console.info(`[Auth] 🔑 Password reset PIN for ${email}: ${code} (valid for 10 minutes)`);
    return { success: true };
  }

  // Production environment with Resend API configured
  if (resendApiKey) {
    try {
      const fromAddress = process.env.EMAIL_FROM || 'Inkwell Notes <auth@inkwell.app>';
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [email],
          subject: 'Your Inkwell Password Reset Code',
          text: `Your password reset code is: ${code}\n\nThis code expires in 10 minutes. If you did not request this, please ignore this email.`,
          html: `<p>Your password reset code is: <strong>${code}</strong></p><p>This code expires in 10 minutes. If you did not request this, please ignore this email.</p>`,
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('[Auth] Resend email dispatch failed:', response.status, errorText);
        return { success: false, error: 'Failed to dispatch reset email via provider.' };
      }

      return { success: true };
    } catch (error) {
      console.error('[Auth] Error sending reset email:', error);
      return { success: false, error: 'Network error communicating with email provider.' };
    }
  }

  // Production without email credentials configured
  console.warn(
    '[Auth] Password reset requested in production, but RESEND_API_KEY is not configured.'
  );
  return {
    success: false,
    error: 'Email delivery service is currently not configured on this server.',
  };
}
