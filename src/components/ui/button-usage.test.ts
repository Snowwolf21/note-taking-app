import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const src = path.resolve(import.meta.dirname, '../..');

/** The only hand-styled buttons. Anything that looks like an ordinary button must use <Button>. */
const ALLOWED: Record<string, number> = {
  'components/ui/Button.tsx': 1,
  'components/navigation/AccountMenu.tsx': 1, // The profile card that opens the account menu.
  'components/SettingsModal.tsx': 1, // Theme and font cards.
  'app/global-error.tsx': 1, // Replaces the whole page, so it cannot rely on the theme.
};

it('ordinary buttons use the shared Button', () => {
  const found = Object.fromEntries(
    readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.tsx') && !file.endsWith('.test.tsx'))
      .map((file) => [file, readFileSync(path.join(src, file), 'utf8').match(/<button\b/g)?.length ?? 0] as const)
      .filter(([, count]) => count > 0),
  );
  expect(found).toEqual(ALLOWED);
});
