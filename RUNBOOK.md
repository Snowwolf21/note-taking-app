# Inkwell run-book

What to do when something breaks, in order. Each scenario says how you will notice, what to check first, how to fix it, and how to know it is fixed. Keep this file current: when an incident teaches you something, add it here the same day.

**Where things are**

| What | Where |
|---|---|
| App | Vercel project (region `dub1`, Dublin, pinned in `vercel.json`) |
| Database | Turso, `aws-eu-west-1` (Ireland) |
| Rate limits | Redis (`REDIS_URL`) |
| Email | Resend |
| Errors | Sentry (alerts by email) |
| Uptime | the external monitor on `/api/health` (README → One-time setup, step 7) |
| Off-site backups | the bucket named in the repository variable `BACKUP_S3_BUCKET`, written nightly by `.github/workflows/backup.yml` |

**`/api/health` answers**

| HTTP | `status` | Meaning | Go to |
|---|---|---|---|
| 200 | `ok` | Database and rate-limit store answer | nothing to do |
| 200 | `impaired` | The site works, but the rate-limit store (Redis) does not answer, or is not configured in production | [Redis down](#4-redis-down) |
| 503 | `degraded` | The database does not answer: nothing that needs data works | [Database down or data lost](#3-database-down-or-data-lost) |
| no answer, 5xx from Vercel | none | The app is not running | [Site down](#1-site-down) |

Add `-H "Authorization: Bearer $HEALTH_CHECK_TOKEN"` to see which service failed and the response time.

---

## 1. Site down

**You notice:** the uptime monitor alerts, or users report it.

1. `curl -si https://<your-domain>/api/health` and read the table above. If it answers `degraded` or `impaired`, go to that scenario.
2. No answer at all: check [Vercel's status page](https://www.vercel-status.com), then Vercel → Deployments. Was there a deploy in the last hour? Then go to [Bad deploy](#2-bad-deploy).
3. Vercel → the project → Logs, filtered to errors: a crash at start-up shows here. Sentry shows the same errors with their source.
4. Nothing deployed and Vercel is fine: Vercel → Usage. A spend cap that paused the project looks exactly like an outage (README → Caps to set with each provider).

**Fixed when:** `/api/health` answers `200 ok`, and `npm run smoke -- https://<your-domain>` passes.

## 2. Bad deploy

**You notice:** errors or a failed smoke check (`Deploy check` workflow) right after a deploy.

1. Roll back first, investigate after: Vercel → Deployments → the last good production deployment → ⋯ → **Instant Rollback**, or `npx vercel rollback`. Takes about a minute; no rebuild.
2. `npm run smoke -- https://<your-domain>`.
3. The database is not rolled back, and does not need to be: migrations only add (README → Rolling back). Never roll back past the first deploy that includes `20261015055001_add_refresh_token_rotation`.
4. Fix forward on a branch. After a rollback, new pushes to `main` build but do not go live until you **Promote** one.

**Fixed when:** the smoke test passes and the Sentry error rate is back to normal.

## 3. Database down or data lost

**You notice:** `/api/health` answers `503 degraded`; or data is missing or wrong (a bad migration, a mistaken delete).

**Down, data intact:**
1. [Turso's status page](https://status.turso.tech). A provider outage: wait, and tell users; nothing in the app can work around it.
2. Not an outage: `turso db show <db>` (is it there, is it the right region?), and check that `DATABASE_AUTH_TOKEN` in Vercel is still valid (`turso db tokens create` makes a new one; Vercel → Settings → Environment Variables, then redeploy).

**Data lost or damaged:** restore into a **new** database, check it, then switch. Never restore over the live one.

*From Turso's point-in-time recovery* (first choice: newest data; how far back it reaches depends on your Turso plan):
```sh
turso db create inkwell-restored --from-db <db> --timestamp 2026-12-06T09:00:00Z   # a moment before the damage, UTC
```

*From the off-site backup* (when Turso itself is the problem, the account is gone, or the damage is older than Turso's window):
```sh
aws s3 ls s3://$BACKUP_S3_BUCKET/inkwell/ ${BACKUP_S3_ENDPOINT:+--endpoint-url $BACKUP_S3_ENDPOINT}   # pick a night
aws s3 cp s3://$BACKUP_S3_BUCKET/inkwell/inkwell-<stamp>.tar.age . ${BACKUP_S3_ENDPOINT:+--endpoint-url $BACKUP_S3_ENDPOINT}
age -d -i ~/path/to/inkwell-backup-key.txt inkwell-<stamp>.tar.age | tar -xf -   # gives inkwell-<stamp>.db and its .json manifest
mkdir -p restore-check && mv inkwell-<stamp>.db* restore-check/
BACKUP_DIR=restore-check npm run db:restore-drill                                  # checksum, row counts, the app can read it
sqlite3 restore-check/inkwell-<stamp>.db 'PRAGMA journal_mode = WAL;'               # Turso imports WAL-mode files
turso db create inkwell-restored --from-file restore-check/inkwell-<stamp>.db
```
Turso's CLI changes; if a flag is refused, `turso db create --help` has the current one.

*Then, either way:*
1. Create the new database in the same region as before (`aws-eu-west-1`). The deploy settings check refuses a production deploy whose database is in another region than `vercel.json`.
2. Check it before anyone uses it: point a **preview** deployment at it (Vercel → Settings → Environment Variables → Preview: `DATABASE_URL` from `turso db show inkwell-restored --url`, `DATABASE_AUTH_TOKEN` from `turso db tokens create inkwell-restored`), redeploy the preview, run `npm run smoke -- <preview-url>`, sign in and open a few notes.
3. Switch production: the same two settings for Production, then Vercel → Deployments → the current production deployment → ⋯ → **Redeploy** (settings apply only to new deployments).
4. Point the nightly backup at the new database: update the repository secrets `PRODUCTION_DATABASE_URL` and `PRODUCTION_DATABASE_READ_TOKEN` (`turso db tokens create inkwell-restored --read-only`), then run **Actions → Production backup → Run workflow**.
5. Keep the damaged database until you are sure nothing else is needed from it; then `turso db destroy <old-db>`.

Everyone stays signed in only if their session rows are in the restored copy; anyone signed in after the restore point is asked to sign in again. Notes written after the restore point are lost unless you copy them over from the old database.

**Fixed when:** `/api/health` answers `200 ok`, the smoke test passes, and the backup workflow succeeds against the new database.

## 4. Redis down

**You notice:** `/api/health` answers `200 impaired`; the log line "Rate-limit store unavailable"; or a Sentry error from the rate limiter.

**What it means:** the site works. Each server instance counts rate limits on its own, so the limits on sign-in attempts, emails and publishing multiply by the number of instances. Not urgent for minutes; urgent for hours, as it weakens the protection against password guessing.

1. The provider's status page and dashboard: an outage, a plan limit (connections, commands per day, memory), or an expired payment.
2. A changed password or address: update `REDIS_URL` in Vercel (Production) and redeploy.
3. Moving to another Redis: create it (TLS, `rediss://`), set `REDIS_URL`, redeploy. Nothing needs migrating: rate-limit counts are short-lived.

**Fixed when:** `/api/health` answers `200 ok`.

## 5. A secret leaked

**You notice:** GitHub secret scanning, a provider's warning email, a secret in a log, a chat or a screenshot. Treat a suspected leak as a leak.

Replace the secret first, then look for misuse. For each, generate the new value, set it in Vercel (Production and Preview, separate values), redeploy, then revoke the old one at the provider.

| Secret | Replace | Side effect |
|---|---|---|
| `JWT_SECRET` | `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` | Everyone is signed out once |
| `API_SIGNING_SECRET` | same command | Clients that sign note requests need the new value |
| `DATABASE_AUTH_TOKEN` | `turso db tokens create <db>`, then `turso db tokens invalidate <db>` to revoke all older ones | Also replace `PRODUCTION_DATABASE_READ_TOKEN` (repository secret): invalidating revokes it too |
| `REDIS_URL` | Rotate the password at the provider | None |
| `RESEND_API_KEY` | Resend → API Keys: create, then delete the old | None |
| `SOCIAL_TOKEN_ENCRYPTION_KEY` | Same command as `JWT_SECRET`, 64 hex characters | Stored social connections cannot be decrypted: users reconnect their accounts |
| OAuth client secrets (Google, LinkedIn, Facebook, Threads, X) | Each provider's developer console | None |
| `SENTRY_AUTH_TOKEN` | Sentry → Settings → Auth Tokens | None |
| Backup bucket keys | The bucket provider's console; update `BACKUP_S3_*` secrets | None |
| The backup private key (`age`) | `age-keygen`, update `BACKUP_AGE_RECIPIENT` | Old backups still need the old key: keep it safe until they expire, as an attacker with it can read them |

Then: if the secret was ever committed, add its hash to `src/server/deploy/published-secrets.ts` (instructions at the top of that file), so it can never be used again. Look at Sentry, Vercel logs and the provider's own logs for use of the old value.

## 6. A provider is down

| Provider | What stops | What to do |
|---|---|---|
| Vercel | Everything | Wait; [status page](https://www.vercel-status.com) |
| Turso | Everything that needs data (`503 degraded`) | [Database down](#3-database-down-or-data-lost) |
| Redis | Nothing visible; limits weaken | [Redis down](#4-redis-down) |
| Resend | Password reset and verification emails; sign-up still works | Wait; users can request a new code later. Check the daily budget was not simply used up (`EMAIL_DAILY_BUDGET`) |
| X, LinkedIn, Threads, Facebook | Publishing to that network only | Wait; the publish result tells the user which failed |
| Sentry | Nothing for users; errors are still in Vercel's logs | Wait |

## 7. Error spike

**You notice:** a Sentry alert (a new issue, or more than 10 in an hour).

1. Open the issue: the release tells you which deploy introduced it, the tags (`module`, `request_id`) where. Search the Vercel logs for the `request_id` to see every line of that request.
2. Started with a deploy: [Bad deploy](#2-bad-deploy).
3. One user: their `userId` is on the event; look at what they did, not at their data.

---

## Production backups

Two independent copies:

1. **Turso's point-in-time recovery**: automatic, newest data, inside Turso. How far back it reaches depends on the plan: check it in the Turso dashboard and write it here: **__ days**.
2. **The nightly off-site copy** (`.github/workflows/backup.yml`, 03:17 UTC): exports the database with a read-only token (`npm run db:export`), proves the copy restores (`npm run db:restore-drill`), encrypts it with `age`, uploads it to a bucket with another provider, and reads it back to check it arrived whole. A run with a setting missing fails rather than doing nothing; a failed run emails you.

### Setting up the off-site copy (once)

1. **Bucket** with another provider than Turso: Cloudflare R2, Backblaze B2 or AWS S3. Turn on versioning, and object lock if offered, so a leaked key cannot delete old backups. Add a lifecycle rule that deletes objects after 35 days.
2. **Access key** for that bucket only, with permission to write and read objects (no delete, no other buckets).
3. **Encryption key**, on your own computer: `age-keygen -o inkwell-backup-key.txt`. Keep the file in your password manager and one more safe place: without it, no backup can be read. Only the public key (the `age1…` line it prints) goes to GitHub.
4. **Read-only database token:** `turso db tokens create <db> --read-only`.
5. **GitHub → Settings → Secrets and variables → Actions:**

   | Kind | Name | Value |
   |---|---|---|
   | Secret | `PRODUCTION_DATABASE_URL` | `turso db show <db> --url` |
   | Secret | `PRODUCTION_DATABASE_READ_TOKEN` | the read-only token |
   | Secret | `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | the bucket key |
   | Variable | `BACKUP_AGE_RECIPIENT` | the `age1…` public key |
   | Variable | `BACKUP_S3_BUCKET` | the bucket name |
   | Variable | `BACKUP_S3_ENDPOINT` | R2 or B2 only: the S3 endpoint URL |
   | Variable | `BACKUP_S3_REGION` | AWS only: the bucket's region (others use `auto`) |

6. **Actions → Production backup → Run workflow.** It should finish green with "Stored s3://…" in its summary. Then do the first restore practice below.

### Restore practice

A backup counts once it has been restored. Do this after setting up, then every three months, and after any change to the backup workflow. It touches nothing live.

1. Off-site copy: follow *From the off-site backup* in [scenario 3](#3-database-down-or-data-lost) up to `turso db create inkwell-restore-practice --from-file …`.
2. Turso's own: `turso db create inkwell-pitr-practice --from-db <db> --timestamp <an hour ago, UTC>`.
3. For each: point a preview deployment at it (scenario 3, *Then*, step 2), run the smoke test, sign in, open a note you know.
4. Clean up: `turso db destroy inkwell-restore-practice`, `turso db destroy inkwell-pitr-practice`, and set the preview's database back.
5. Record it:

| Date | Copy restored | Backup from | Minutes to a working preview | Problems found |
|---|---|---|---|---|
| | | | | |

### The local nightly job (development machine only)

`scripts/nightly-maintenance.sh` backs up, restore-tests and cleans the **local** SQLite database from cron at 02:30 and logs to `backups/maintenance.log`. It does not back up production. On macOS, cron cannot reach `~/Desktop` until System Settings → Privacy & Security → Full Disk Access includes `/usr/sbin/cron`, and cron skips runs while the Mac sleeps. If the log's last entry is older than a day, it is not running.
