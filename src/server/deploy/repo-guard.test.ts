import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { branchProtectionProblems, checkBranchProtection, protectionSettings, repositoryFromRemote, REQUIRED_CHECKS } from './repo-guard';

/** What GitHub reported for main on 2026-12-05, before protection was set up. */
const UNPROTECTED = { protected: false, protection: { enabled: false, required_status_checks: { enforcement_level: 'off', contexts: [], checks: [] } } };
const PROTECTED = {
  protected: true,
  protection: { enabled: true, required_status_checks: { enforcement_level: 'everyone', contexts: REQUIRED_CHECKS, checks: REQUIRED_CHECKS.map(context => ({ context, app_id: 15368 })) } },
};

describe('the branch protection check', () => {
  it('fails the repository as it was found: main open to direct pushes', () => {
    const problems = branchProtectionProblems(UNPROTECTED);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('main is not protected');
  });

  it('passes main protected for everyone with every CI check required', () => {
    expect(branchProtectionProblems(PROTECTED)).toEqual([]);
  });

  it('fails protection that does not wait for CI', () => {
    const problems = branchProtectionProblems({ ...PROTECTED, protection: { enabled: true, required_status_checks: { enforcement_level: 'everyone', contexts: [], checks: [] } } });
    expect(problems.join('\n')).toContain(`"${REQUIRED_CHECKS[0]}"`);
  });

  it('fails protection that lets admins push past CI', () => {
    const problems = branchProtectionProblems({ ...PROTECTED, protection: { enabled: true, required_status_checks: { ...PROTECTED.protection.required_status_checks, enforcement_level: 'non_admins' } } });
    expect(problems).toEqual([expect.stringContaining('do not apply to admins')]);
  });

  it('asks GitHub for main and reports an error answer instead of passing', async () => {
    const urls: string[] = [];
    const fetch = (async (url: string) => { urls.push(url); return new Response('{"message":"Not Found"}', { status: 404 }); }) as typeof globalThis.fetch;
    expect(await checkBranchProtection({ repository: 'o/r', fetch })).toEqual(['GitHub answered 404 for https://api.github.com/repos/o/r/branches/main.']);
    expect(urls).toEqual(['https://api.github.com/repos/o/r/branches/main']);
  });

  it('reports an unreachable GitHub instead of passing', async () => {
    const fetch = (async () => { throw new Error('getaddrinfo ENOTFOUND'); }) as typeof globalThis.fetch;
    expect((await checkBranchProtection({ repository: 'o/r', fetch }))[0]).toContain('Could not reach GitHub');
  });

  it.each([
    ['https://github.com/Owner/repo.git', 'Owner/repo'],
    ['git@github.com:Owner/repo.git', 'Owner/repo'],
    ['https://github.com/Owner/repo', 'Owner/repo'],
    ['https://gitlab.com/Owner/repo.git', null],
  ])('reads the repository from the remote %s', (remote, expected) => {
    expect(repositoryFromRemote(remote)).toBe(expected);
  });
});

describe('the protection settings', () => {
  it('require a pull request and passing CI from everyone, and keep history', () => {
    const settings = protectionSettings();
    expect(settings.required_status_checks).toEqual({ strict: true, contexts: REQUIRED_CHECKS });
    expect(settings.enforce_admins).toBe(true);
    expect(settings.required_pull_request_reviews).toBeTruthy();
    expect(settings.allow_force_pushes).toBe(false);
    expect(settings.allow_deletions).toBe(false);
  });

  it('name checks that CI really runs on pull requests to main', () => {
    // GitHub matches required checks by job name. A renamed job would leave every pull request waiting forever.
    const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
    expect(workflow).toMatch(/^ {2}pull_request:\n {4}branches: \[main\]$/m);
    const jobNames = [...workflow.split(/^jobs:$/m)[1].matchAll(/^ {4}name: (.+)$/gm)].map(m => m[1].trim());
    for (const check of REQUIRED_CHECKS) expect(jobNames).toContain(check);
  });

  it('are checked every day and after each push to main', () => {
    const workflow = readFileSync('.github/workflows/repo-guard.yml', 'utf8');
    expect(workflow).toMatch(/schedule:/);
    expect(workflow).toMatch(/push:\n {4}branches: \[main\]/);
    expect(workflow).toContain('scripts/repo-guard.mts');
  });
});

describe('npm run repo:protect', () => {
  /** Runs the script with a pretend `gh` that records each call and answers from `branch`. */
  function protect(branch: object, failOn?: string) {
    const dir = mkdtempSync(path.join(tmpdir(), 'fake-gh-'));
    const log = path.join(dir, 'calls.jsonl');
    writeFileSync(path.join(dir, 'gh'), `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
const body = args.includes('--input') ? fs.readFileSync(0, 'utf8') : '';
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args, body: body && JSON.parse(body) }) + '\\n');
if (${JSON.stringify(failOn ?? null)} && args.join(' ').includes(${JSON.stringify(failOn ?? '')})) { console.error('HTTP 403: Resource not accessible'); process.exit(1); }
if (!args.includes('-X')) console.log(${JSON.stringify(JSON.stringify(branch))});
`);
    chmodSync(path.join(dir, 'gh'), 0o755);
    const result = spawnSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/repo-protect.mts'], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}`, GITHUB_REPOSITORY: 'o/r' },
    });
    const calls = (() => { try { return readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line)); } catch { return []; } })();
    return { ...result, calls };
  }

  it('protects main, turns on secret push protection, and confirms both', () => {
    const { status, stdout, calls } = protect(PROTECTED);
    expect(status).toBe(0);
    expect(calls[0].args).toEqual(['api', '-X', 'PUT', 'repos/o/r/branches/main/protection', '--input', '-']);
    expect(calls[0].body).toEqual(protectionSettings());
    expect(calls[1].args).toEqual(['api', '-X', 'PATCH', 'repos/o/r', '--input', '-']);
    expect(calls[1].body.security_and_analysis.secret_scanning_push_protection).toEqual({ status: 'enabled' });
    expect(calls[2].args).toEqual(['api', 'repos/o/r/branches/main']);
    expect(stdout).toContain('Verified');
  });

  it('fails when GitHub still reports main unprotected afterwards', () => {
    const { status, stderr } = protect(UNPROTECTED);
    expect(status).toBe(1);
    expect(stderr).toContain('did not take effect');
  });

  it('fails with GitHub\'s answer when it refuses, without claiming success', () => {
    const { status, stdout, stderr, calls } = protect(PROTECTED, '/protection');
    expect(status).toBe(1);
    expect(stderr).toContain('HTTP 403');
    expect(stdout).toBe('');
    expect(calls).toHaveLength(1);
  });
});
