import { execFileSync } from 'node:child_process';
import { checkBranchProtection, PROTECTED_BRANCH, repositoryFromRemote, REQUIRED_CHECKS } from '../src/server/deploy/repo-guard.ts';

/** npm run repo:check — confirms main still only accepts changes that passed CI. Needs no admin rights. */
export function currentRepository(): string {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  const remote = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' });
  const repository = repositoryFromRemote(remote);
  if (!repository) throw new Error(`origin is not a GitHub repository: ${remote.trim()}`);
  return repository;
}

if (import.meta.filename === process.argv[1]) {
  const repository = currentRepository();
  const problems = await checkBranchProtection({ repository, token: process.env.GITHUB_TOKEN || undefined });
  if (problems.length) {
    console.error(`✗ ${repository}:\n  - ${problems.join('\n  - ')}`);
    process.exitCode = 1;
  } else {
    console.log(`✓ ${repository}: ${PROTECTED_BRANCH} is protected and requires ${REQUIRED_CHECKS.map(c => `"${c}"`).join(', ')} for everyone.`);
  }
}
