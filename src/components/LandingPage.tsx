'use client';

import Link from 'next/link';
import { ArrowRight, Check, Layers3, PenLine, Share2, ShieldCheck, Sparkles } from 'lucide-react';
import { Button, buttonClassName } from '@/components/ui/Button';
import { HeroMockup } from '@/components/landing/HeroMockup';
import { LandingFaq } from '@/components/landing/LandingFaq';

interface LandingPageProps {
  onSignIn: () => void;
  onRegister: () => void;
}

// In the order a note goes through them.
const steps = [
  {
    icon: PenLine,
    title: 'Write without managing files',
    description: 'A quiet page that saves as you type. Headings, lists, tables and checklists included.',
  },
  {
    icon: Layers3,
    title: 'Keep it private until it’s ready',
    description: 'Nothing leaves your notebook on its own. Tag, search and archive the ideas you’re not ready to post.',
  },
  {
    icon: Share2,
    title: 'Publish from the note itself',
    description: 'Connect LinkedIn, X, Threads and Facebook Pages, then send one note to the ones you choose.',
  },
];

export function LandingPage({ onSignIn, onRegister }: LandingPageProps) {
  return (
    <main
      className="relative isolate min-h-dvh overflow-clip bg-(--bg-main) text-(--text-main)"
      style={{ fontFamily: 'var(--font-family-active)' }}
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-176"
        style={{ background: 'radial-gradient(ellipse at 50% 0%, color-mix(in srgb, var(--primary) 18%, transparent), transparent 62%)' }}
        aria-hidden="true"
      />
      <div
        className="landing-drift pointer-events-none absolute -right-40 top-64 -z-10 h-96 w-96 rounded-full blur-3xl"
        style={{ backgroundColor: 'color-mix(in srgb, var(--primary) 10%, transparent)' }}
        aria-hidden="true"
      />

      <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-5 sm:px-8 lg:px-12">
        <a href="#" className="flex min-h-11 items-center gap-3 rounded-xl focus-ring" aria-label="Inkwell home">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-(--primary) text-(--primary-contrast) shadow-lg">
            <PenLine className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>
            <span className="block text-lg font-bold tracking-tight">Inkwell</span>
            <span className="hidden text-[11px] font-medium tracking-wide text-(--text-muted) sm:block">A home for your thoughts</span>
          </span>
        </a>

        <nav className="flex shrink-0 items-center gap-1 sm:gap-6" aria-label="Main navigation">
          <a href="#features" className="hidden text-sm font-medium text-(--text-muted) transition hover:text-(--text-main) sm:inline-flex">
            Features
          </a>
          <Button variant="ghost" onClick={onSignIn}>Sign in</Button>
          <Button onClick={onRegister} className="hidden min-[390px]:inline-flex">Start writing free</Button>
        </nav>
      </header>

      <section className="mx-auto grid w-full max-w-7xl items-center gap-14 px-5 pb-20 pt-12 sm:px-8 sm:pt-16 lg:grid-cols-[1.02fr_0.98fr] lg:gap-12 lg:px-12 lg:pb-20 lg:pt-20">
        <div className="landing-stagger mx-auto flex max-w-2xl flex-col items-start justify-center md:items-center md:text-center lg:mx-0 lg:items-start lg:text-left">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-(--primary)/20 bg-(--primary)/8 px-3 py-1.5 text-xs font-semibold text-(--primary)">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Posts to LinkedIn, X, Threads &amp; Facebook
          </div>
          <h1 className="text-[2.5rem] font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.5rem]">
            Write it once.<br />
            <span className="text-(--primary) sm:whitespace-nowrap">Publish{'\u00a0'}it everywhere.</span>
          </h1>
          <p className="mt-6 max-w-xl text-pretty text-base leading-7 text-(--text-muted) sm:text-lg sm:leading-8">
            Inkwell is a private notebook that posts. Work an idea out in peace, then send it to LinkedIn, X, Threads and Facebook Pages from the same page.
          </p>

          <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
            <Button size="lg" onClick={onRegister} rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}>Start writing free</Button>
            <Link href="/notes" className={buttonClassName({ variant: 'secondary', size: 'lg' })}>Try without an account</Link>
          </div>

          <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-(--text-muted) md:justify-center lg:justify-start">
            <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-(--primary)" aria-hidden="true" />No account needed to start</span>
            <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-(--primary)" aria-hidden="true" />Saves as you type</span>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-(--text-muted) md:justify-center lg:justify-start">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-(--primary)" aria-hidden="true" />
            Nothing is posted until you press Publish.
            <Link href="/privacy" className="inline-flex min-h-11 items-center underline underline-offset-2 hover:text-(--text-main)">How we handle your data</Link>
          </p>
        </div>

        <HeroMockup />
      </section>

      <section id="features" className="border-y border-(--border-color) bg-(--bg-surface)">
        <div className="mx-auto w-full max-w-7xl px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
          <div className="landing-reveal max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-(--primary)">How it works</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-(--text-main) sm:text-4xl">From rough note to published post.</h2>
            <p className="mt-4 text-sm leading-6 text-(--text-muted) sm:text-base">No copying between a notes app and four different websites.</p>
          </div>
          <ol className="landing-reveal-stagger mt-10 grid gap-4 md:grid-cols-3">
            {steps.map(({ icon: Icon, title, description }, index) => (
              <li key={title} className="rounded-2xl border border-(--border-color) bg-(--bg-card) p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-(--primary)/15 bg-(--primary)/8 text-(--primary)">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="text-xs font-bold uppercase tracking-[0.2em] text-(--primary)">Step {index + 1}</span>
                </div>
                <h3 className="mt-5 text-base font-semibold text-(--text-main)">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-(--text-muted)">{description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <LandingFaq />

      <section className="landing-reveal mx-auto flex w-full max-w-7xl flex-col items-start justify-between gap-6 px-5 py-14 sm:px-8 md:flex-row md:items-center lg:px-12 lg:py-16">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-(--text-main) sm:text-3xl">Your next post is probably already in your notes.</h2>
          <p className="mt-2 text-sm text-(--text-muted)">Start with a blank page. Publish when it’s ready.</p>
        </div>
        <Button size="lg" onClick={onRegister} className="w-full shrink-0 whitespace-nowrap md:w-auto" rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}>Start writing free</Button>
      </section>

      <footer className="border-t border-(--border-color)">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-5 py-6 text-xs text-(--text-muted) sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
          <span>© {new Date().getFullYear()} Inkwell. Write once, publish everywhere.</span>
          <nav className="flex flex-wrap items-center gap-x-5 gap-y-2" aria-label="Footer">
            <Link href="/privacy" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-(--text-main)">Privacy</Link>
            <Link href="/terms" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-(--text-main)">Terms</Link>
            <Link href="/notes" className={buttonClassName({ variant: 'link', className: 'w-fit' })}>Try without an account</Link>
          </nav>
        </div>
      </footer>
    </main>
  );
}
