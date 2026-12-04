export const TRASH_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Notes trashed before this moment are deleted forever. */
export const trashCutoff = (now = Date.now()) => new Date(now - TRASH_RETENTION_DAYS * DAY_MS);

export const trashExpiry = (deletedAt: string) => new Date(new Date(deletedAt).getTime() + TRASH_RETENTION_DAYS * DAY_MS);
