#!/bin/sh
# Nightly database maintenance, run by cron: back up, check the backup restores, then remove expired data.
# Cleanup runs only after a good backup, so anything it removes can still be recovered.
# Output is appended to backups/maintenance.log.
set -eu
PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin"
cd "$(dirname "$0")/.."
mkdir -p backups
exec >> backups/maintenance.log 2>&1
echo "=== $(date -u +%Y-%m-%dT%H:%M:%SZ)"
npm run --silent db:backup
npm run --silent db:restore-drill
npm run --silent db:cleanup
