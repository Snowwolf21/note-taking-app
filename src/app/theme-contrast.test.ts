import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(path.resolve(import.meta.dirname, 'globals.css'), 'utf8');
const readVars = (selector: string) => {
  const start = css.indexOf(selector);
  return Object.fromEntries(
    [...css.slice(start, css.indexOf('}', start)).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]),
  );
};
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const tint = (fg: number[], bg: number[], alpha: number) => fg.map((c, i) => c * alpha + bg[i] * (1 - alpha));

const root = readVars(':root');
const themes = {
  dark: root,
  ...Object.fromEntries(['light', 'sepia', 'slate'].map((t) => [t, { ...root, ...readVars(`html[data-theme="${t}"]`) }])),
};

describe.each(Object.entries(themes))('%s theme meets WCAG AA for text', (_name, vars) => {
  const color = (name: string) => channels(vars[name]);

  it.each(['text-main', 'text-muted', 'primary', 'danger-text', 'warning-text', 'success-text'])('%s', (name) => {
    for (const background of ['bg-main', 'bg-surface', 'bg-surface-hover']) {
      expect(contrast(color(name), color(background)), `on ${background}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('primary buttons and selected items', () => {
    expect(contrast(color('primary-contrast'), color('primary'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color('primary-contrast'), color('primary-hover'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color('primary'), tint(color('primary'), color('bg-surface'), 0.15))).toBeGreaterThanOrEqual(4.5);
  });
});
