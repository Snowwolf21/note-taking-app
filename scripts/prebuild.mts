import { readFileSync } from 'node:fs';
import { deployEnvProblems } from '../src/server/deploy/env-check.ts';
import { migrateDatabase, run } from './db-config.mts';

/**
 * Runs before `next build`. On Vercel it refuses to build a deploy that is missing settings, and a production
 * build brings the database up to date first, so new code never runs against an old schema. Migrations only
 * add, never remove (see migrations.test.ts), so the previous deploy keeps working on the new schema, and a
 * rollback stays safe. Preview builds never touch the database.
 *
 * Local builds and CI are not deploys and skip all of this. DEPLOY_CHECK=1 runs the settings check anywhere.
 */
await run(async () => {
  const target = process.env.VERCEL_ENV;
  if (!target && process.env.DEPLOY_CHECK !== '1') return;

  const { regions } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as { regions?: string[] };
  const problems = deployEnvProblems(process.env, regions ?? []);
  if (problems.length) {
    throw new Error(`This deploy is missing settings. Add them under Vercel → Settings → Environment Variables${target ? ` for ${target}` : ''}:\n  - ${problems.join('\n  - ')}`);
  }
  console.log('✓ Deploy settings are complete.');
  if (target === 'production') await migrateDatabase();
});
