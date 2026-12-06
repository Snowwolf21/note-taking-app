import { db } from '@/lib/db';
import { logger } from '@/lib/logger';

export interface PaidCall {
  /** resend, x, linkedin, threads, facebook */
  provider: string;
  /** What the call was for, as the usage report groups it. */
  feature: string;
  userId?: string | null;
  units?: number;
  ok: boolean;
}

/**
 * Records one call to a paid service: a structured log line (`event: paid_call`, for the host's log search) and
 * a UsageEvent row (for `npm run usage:report`). Call it only when the request actually reached the provider.
 * Recording never fails the feature it measures.
 */
export async function recordPaidCall(call: PaidCall): Promise<void> {
  const event = { provider: call.provider.toLowerCase(), feature: call.feature, userId: call.userId ?? null, units: call.units ?? 1, ok: call.ok };
  logger.info('paid_call', { event: 'paid_call', ...event, userId: event.userId ?? undefined });
  try {
    await db.usageEvent.create({ data: event });
  } catch (error) {
    logger.error('Could not record a paid call', error, { module: 'usage', provider: call.provider, feature: call.feature });
  }
}
