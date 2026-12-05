/**
 * Every push to `main` deploys to production, so `main` must only ever receive code that passed CI. GitHub
 * enforces that with branch protection: changes arrive through pull requests, and a pull request can merge only
 * once the checks below are green. These are the settings, kept in the repo (`npm run repo:protect` applies them)
 * and verified by `npm run repo:check`, which the "Repo guard" workflow runs daily and after every push to main.
 */

export const PROTECTED_BRANCH = 'main';

/**
 * Job names in .github/workflows/ci.yml that must pass before a pull request can merge. GitHub matches them
 * by name, so renaming a job without updating this list would leave every pull request waiting forever.
 */
export const REQUIRED_CHECKS = ['Code Quality & Unit Tests'];

/** The body for PUT /repos/{repo}/branches/main/protection. */
export function protectionSettings() {
  return {
    // Strict: the branch must be up to date with main, so what merges is exactly what was tested.
    required_status_checks: { strict: true, contexts: REQUIRED_CHECKS },
    // Applies to the owner too: no direct pushes that skip CI.
    enforce_admins: true,
    // A pull request is required; zero approvals, so a solo maintainer can still merge their own.
    required_pull_request_reviews: { required_approving_review_count: 0, dismiss_stale_reviews: false },
    restrictions: null,
    required_conversation_resolution: true,
    // History stays as it is, so every past deploy can be found and rolled back to.
    allow_force_pushes: false,
    allow_deletions: false,
  };
}

interface PublicBranch {
  protected?: boolean;
  protection?: {
    enabled?: boolean;
    required_status_checks?: { enforcement_level?: string; contexts?: string[]; checks?: { context: string }[] };
  };
}

/** What is wrong with a branch as GET /repos/{repo}/branches/{branch} reports it (readable without admin rights). */
export function branchProtectionProblems(branch: PublicBranch): string[] {
  if (!branch.protected || !branch.protection?.enabled) {
    return [`${PROTECTED_BRANCH} is not protected: anything pushed to it deploys to production without passing CI. Run  npm run repo:protect`];
  }
  const problems: string[] = [];
  const checks = branch.protection.required_status_checks;
  const required = new Set([...(checks?.contexts ?? []), ...(checks?.checks ?? []).map(c => c.context)]);
  for (const name of REQUIRED_CHECKS) {
    if (!required.has(name)) problems.push(`${PROTECTED_BRANCH} does not require the "${name}" check to pass before merging.`);
  }
  if (checks?.enforcement_level !== 'everyone') {
    problems.push(`${PROTECTED_BRANCH}'s required checks do not apply to admins (enforcement: ${checks?.enforcement_level ?? 'off'}), so the owner can push past CI.`);
  }
  return problems;
}

interface CheckOptions {
  repository: string;
  token?: string;
  fetch?: typeof fetch;
}

export async function checkBranchProtection({ repository, token, fetch: get = fetch }: CheckOptions): Promise<string[]> {
  const address = `https://api.github.com/repos/${repository}/branches/${PROTECTED_BRANCH}`;
  const headers: Record<string, string> = { accept: 'application/vnd.github+json', 'user-agent': 'repo-guard' };
  if (token) headers.authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await get(address, { headers });
  } catch (error) {
    return [`Could not reach GitHub to check ${PROTECTED_BRANCH}: ${(error as Error).message}`];
  }
  if (!response.ok) return [`GitHub answered ${response.status} for ${address}.`];
  return branchProtectionProblems((await response.json()) as PublicBranch);
}

/** "owner/name" from an https or ssh GitHub remote address. */
export function repositoryFromRemote(remote: string): string | null {
  const match = /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/.exec(remote.trim());
  return match ? match[1] : null;
}
