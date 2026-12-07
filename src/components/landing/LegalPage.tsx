import Link from 'next/link';
import type { ReactNode } from 'react';
import { PenLine } from 'lucide-react';

/** The frame shared by the privacy and terms pages: a plain, readable column. */

export function supportEmail(): string | null {
  return process.env.SUPPORT_EMAIL?.trim() || null;
}

/** How to reach a person: SUPPORT_EMAIL, which production must set (replies to the app's own mail may reach no one). */
export function ContactLine() {
  const email = supportEmail();
  return email
    ? <>write to <a href={`mailto:${email}`} className="underline underline-offset-2">{email}</a> from the address on your account</>
    : <>contact us from the address on your account</>;
}

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="min-h-dvh bg-(--bg-main) text-(--text-main)">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" className="flex min-h-11 items-center gap-3 rounded-xl focus-ring">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-(--primary) text-(--primary-contrast)">
            <PenLine className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="text-lg font-bold tracking-tight">Inkwell</span>
        </Link>
        <Link href="/notes" className="inline-flex min-h-11 items-center text-sm font-medium text-(--text-muted) hover:text-(--text-main)">Open the app</Link>
      </header>
      <article className="mx-auto w-full max-w-3xl px-5 pb-20 pt-8 sm:px-8 [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:mt-2 [&_p]:mt-4 [&_ul]:mt-4 [&_ul]:list-disc [&_ul]:pl-5 text-base leading-7 text-(--text-muted) [&_h2]:text-(--text-main) [&_strong]:text-(--text-main)">
        <h1 className="text-4xl font-semibold tracking-tight text-(--text-main)">{title}</h1>
        <p className="text-sm">Last updated {updated}</p>
        {children}
      </article>
    </main>
  );
}
