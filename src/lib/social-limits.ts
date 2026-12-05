/**
 * Publishing posts to networks that charge or cap the app (X bills API posts). One publish can reach up to
 * 20 accounts, so requests and posts are limited separately.
 */
export const PUBLISH_LIMITS = {
  /** Publish requests per user: a burst, and an hour. */
  perMinute: { limit: 5, windowMs: 60_000 },
  perHour: { limit: 20, windowMs: 60 * 60_000 },
  /** Posts (one per account published to) per user in 24 hours, counted from the posts themselves. */
  postsPerDay: 50,
};
