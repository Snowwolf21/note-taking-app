import { spawnSync } from 'node:child_process';
import { branchProtectionProblems, PROTECTED_BRANCH, protectionSettings } from '../src/server/deploy/repo-guard.ts';
import { currentRepository } from './repo-guard.mts';

/**
 * npm run repo:protect — applies the settings in src/server/deploy/repo-guard.ts with the GitHub CLI (run
 * `gh auth login` first; it needs admin rights on the repository), turns on secret scanning with push
 * protection, then checks the result the same way the Repo guard workflow does.
 */
function gh(args: string[], body?: unknown): string {
  const input = body === undefined ? [] : ['--input', '-'];
  const result = spawnSync('gh', ['api', ...args, ...input], { input: body === undefined ? '' : JSON.stringify(body), encoding: 'utf8' });
  if (result.error) throw new Error(`Could not run the GitHub CLI (${result.error.message}). Install it from https://cli.github.com.`);
  if (result.status !== 0) throw new Error(`gh api ${args.join(' ')} failed:\n${result.stderr || result.stdout}`);
  return result.stdout;
}

try {
  const repository = currentRepository();
  gh(['-X', 'PUT', `repos/${repository}/branches/${PROTECTED_BRANCH}/protection`], protectionSettings());
  console.log(`✓ ${PROTECTED_BRANCH} protected: pull requests only, CI must pass, no force pushes.`);

  gh(['-X', 'PATCH', `repos/${repository}`], {
    security_and_analysis: {
      secret_scanning: { status: 'enabled' },
      secret_scanning_push_protection: { status: 'enabled' },
    },
  });
  console.log('✓ Secret scanning and push protection on: a push containing a known kind of credential is refused.');

  const problems = branchProtectionProblems(JSON.parse(gh([`repos/${repository}/branches/${PROTECTED_BRANCH}`])));
  if (problems.length) throw new Error(`The settings did not take effect:\n  - ${problems.join('\n  - ')}`);
  console.log('✓ Verified from the outside.');
} catch (error) {
  console.error(`✗ ${(error as Error).message}`);
  process.exitCode = 1;
}
