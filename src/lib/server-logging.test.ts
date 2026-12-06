import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Server code logs through the logger, which scrubs secrets, adds the request and user, and reports errors to
 * Sentry. A bare console call does none of that, so it is not allowed back in.
 */
const SERVER_DIRECTORIES = ['src/app/api', 'src/server'];
const SERVER_LIBRARIES = ['auth.ts', 'auth-oauth.ts', 'api-handler.ts', 'api-response.ts', 'api-request.ts', 'session-user.ts', 'rate-limit.ts', 'linkedin.ts', 'social.ts', 'email.ts', 'email-budget.ts', 'db.ts', 'trash.ts', 'note-ownership.ts'];
// The one exception: in local development an email is printed instead of sent, so its link can be followed.
const ALLOWED = [{ file: 'src/lib/email.ts', line: /console\.info\(`\[Email\] To / }];

function files(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('server code', () => {
  it('logs through the logger, never console', () => {
    const checked = [...SERVER_DIRECTORIES.flatMap(files), ...SERVER_LIBRARIES.map((name) => `src/lib/${name}`)];
    const offenders = checked.flatMap((file) =>
      readFileSync(file, 'utf8').split('\n').flatMap((line, index) =>
        /(?<!["'`])\bconsole\.(log|info|warn|error|debug)\(/.test(line) &&
        !ALLOWED.some((allowed) => allowed.file === file && allowed.line.test(line))
          ? [`${file}:${index + 1}`]
          : []));
    expect(offenders).toEqual([]);
  });
});
