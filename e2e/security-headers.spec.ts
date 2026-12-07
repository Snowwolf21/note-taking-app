import { test, expect } from './mock-api';

/**
 * The headers the browser actually receives, and what it does with them. CI runs this against the production
 * build, which is what gets deployed.
 */
const production = process.env.E2E_SERVER === 'production';

test.describe('security headers', () => {
  test('every page gets HSTS, framing and sniffing protection, and a nonce-only script policy', async ({ page }) => {
    const response = await page.goto('/');
    const headers = response!.headers();
    expect(headers['strict-transport-security']).toBe('max-age=63072000; includeSubDomains');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-xss-protection']).toBe('0');

    const policy = headers['content-security-policy'];
    // Exactly one policy: two would both apply, and the stricter could break the page.
    expect(policy).not.toContain(',');
    const scripts = /script-src ([^;]+)/.exec(policy)![1];
    expect(scripts).toMatch(/'nonce-[A-Za-z0-9+/=]{16,}'/);
    expect(scripts).not.toContain("'unsafe-inline'");
    if (production) {
      expect(scripts).not.toContain("'unsafe-eval'");
      expect(policy).not.toMatch(/connect-src[^;]*\bws:/);
    }
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
  });

  test('each response gets a new nonce', async ({ page }) => {
    const nonce = async () => /'nonce-([^']+)'/.exec((await page.goto('/'))!.headers()['content-security-policy'])![1];
    expect(await nonce()).not.toBe(await nonce());
  });

  test('the app runs with no policy violations, and the theme script still applies the saved theme', async ({ page, api }) => {
    const violations: string[] = [];
    await page.exposeFunction('reportViolation', (v: string) => violations.push(v));
    await page.addInitScript(() => {
      localStorage.setItem('inkwell_color_theme', 'slate');
      document.addEventListener('securitypolicyviolation', e =>
        (window as unknown as { reportViolation: (v: string) => void }).reportViolation(`${e.violatedDirective} ${e.blockedURI}`));
    });
    api.notes = [];
    await page.goto('/notes');
    await expect(page.getByRole('button', { name: /new note/i }).first()).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'slate');
    expect(violations).toEqual([]);
  });

  test('script injected into the page does not run, though the app\'s own scripts do', async ({ page }) => {
    // What a stored XSS amounts to: markup the app did not write, served inside its page, under its policy.
    await page.route('**/', async route => {
      const response = await route.fetch();
      const html = (await response.text()).replace('<body', [
        '<script>window.injectedScript = true</script>',
        '<img src="/missing.png" onerror="window.injectedHandler = true">',
        '<body',
      ].join(''));
      await route.fulfill({ response, body: html });
    });
    const blocked: string[] = [];
    page.on('console', message => { if (/Content Security Policy/i.test(message.text())) blocked.push(message.text()); });
    await page.goto('/');
    // React is running: the button opens its dialog.
    await page.getByRole('button', { name: 'Start writing free' }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const ran = await page.evaluate(() => {
      const w = window as unknown as { injectedScript?: boolean; injectedHandler?: boolean };
      return { script: Boolean(w.injectedScript), handler: Boolean(w.injectedHandler) };
    });
    expect(ran).toEqual({ script: false, handler: false });
    expect(blocked.length).toBeGreaterThanOrEqual(2);
  });

  test('API responses forbid any content from loading', async ({ request }) => {
    const response = await request.get('/api/auth/oauth/providers');
    expect(response.headers()['content-security-policy']).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(response.headers()['strict-transport-security']).toBeTruthy();
  });
});
