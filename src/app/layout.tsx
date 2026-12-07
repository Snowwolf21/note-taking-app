import type { Metadata } from 'next';
import { Inter, Lora, Fira_Code } from 'next/font/google';
import { headers } from 'next/headers';
import Script from 'next/script';
import { Providers } from './providers';
import { ToastContainer } from '@/components/ui/ToastContainer';

import { DEFAULT_COLOR_THEME } from '@/lib/themes';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
  // Inter is the default active font — preload it eagerly
});

const lora = Lora({
  subsets: ['latin'],
  variable: '--font-serif',
  display: 'swap',
  preload: false, // Only loaded when user switches to serif theme
});

const firaCode = Fira_Code({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
  preload: false, // Only loaded when user switches to mono theme
});

export const metadata: Metadata = {
  title: 'Inkwell — Write once, publish everywhere',
  description:
    'A private notebook that publishes to LinkedIn, X, Threads and Facebook Pages from the same page.',
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // The middleware's per-response nonce. Reading it makes every page render per request: a page built ahead of
  // time would carry no nonce, and the Content-Security-Policy would block all its scripts (e2e/security-headers
  // tests this on the production build). Next.js puts the nonce on its own scripts; the theme script gets it here.
  // So no page, the landing page included, is cached at the CDN; only /_next/static is. This is a choice: Next's
  // experimental `sri` option hashes the script files, but a static page still carries about ten inline scripts
  // that change with every build, and a policy that let them run would let injected scripts run too.
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en" data-theme={DEFAULT_COLOR_THEME} className={`${inter.variable} ${lora.variable} ${firaCode.variable}`} suppressHydrationWarning>
      <head>
        <Script id="theme-preference" strategy="beforeInteractive" nonce={nonce}>
          {`(() => {
            try {
              const colorTheme = localStorage.getItem('inkwell_color_theme');
              if (['dark', 'light', 'sepia', 'slate'].includes(colorTheme)) {
                document.documentElement.dataset.theme = colorTheme;
              }
              const fontTheme = localStorage.getItem('inkwell_font_theme');
              if (['sans', 'serif', 'mono'].includes(fontTheme)) {
                document.documentElement.dataset.font = fontTheme;
              }
            } catch (error) {
              console.error('Unable to restore theme preferences:', error);
            }
          })();`}
        </Script>
      </head>
      <body
        className="antialiased min-h-screen bg-(--bg-main) text-(--text-main) transition-colors duration-200"
        style={{ fontFamily: 'var(--font-family-active)' }}
      >
        <Providers>
          {children}
          <ToastContainer />
        </Providers>
      </body>
    </html>
  );
}
