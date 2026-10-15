'use client';

import {
  ArrowRight,
  BookOpen,
  Check,
  FileText,
  Layers3,
  PenLine,
  Search,
  Share2,
  Sparkles,
} from 'lucide-react';

interface LandingPageProps {
  onExplore: () => void;
  onSignIn: () => void;
  onRegister: () => void;
}

const features = [
  {
    icon: PenLine,
    title: 'Capture the thought',
    description: 'A quiet, focused editor makes it easy to get ideas out of your head and into words.',
  },
  {
    icon: Layers3,
    title: 'Pick up where you left off',
    description: 'Save unfinished work as a draft, organize with tags, and archive notes when you’re done.',
  },
  {
    icon: Share2,
    title: 'Share when you’re ready',
    description: 'Connect supported social accounts and publish a note to one or more destinations.',
  },
];

export function LandingPage({ onExplore, onSignIn, onRegister }: LandingPageProps) {
  return (
    <main
      className="relative isolate min-h-dvh overflow-hidden bg-(--bg-main) text-(--text-main)"
      style={{ fontFamily: 'var(--font-family-active)' }}
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-176"
        style={{ background: 'radial-gradient(ellipse at 50% 0%, color-mix(in srgb, var(--primary) 18%, transparent), transparent 62%)' }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -right-40 top-64 -z-10 h-96 w-96 rounded-full blur-3xl"
        style={{ backgroundColor: 'color-mix(in srgb, var(--primary) 10%, transparent)' }}
        aria-hidden="true"
      />

      <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-5 sm:px-8 lg:px-12">
        <a href="#" className="flex items-center gap-3 rounded-xl focus-ring" aria-label="Inkwell home">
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
          <button
            type="button"
            onClick={onSignIn}
            className="rounded-lg px-2 py-2 text-xs font-semibold text-(--text-muted) transition hover:text-(--text-main) focus-ring sm:text-sm"
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={onRegister}
            className="hidden rounded-lg bg-(--primary) px-4 py-2.5 text-sm font-bold text-(--primary-contrast) shadow-lg transition hover:bg-(--primary-hover) focus-ring min-[360px]:inline-flex"
          >
            Get started
          </button>
        </nav>
      </header>

      <section className="mx-auto grid w-full max-w-7xl items-center gap-14 px-5 pb-20 pt-12 sm:px-8 sm:pt-16 lg:grid-cols-[1.02fr_0.98fr] lg:gap-12 lg:px-12 lg:pb-28 lg:pt-20">
        <div className="motion-fade-up flex flex-col justify-center md:items-center lg:items-start max-w-2xl">
          <div className="w-65 mb-6 inline-flex items-center gap-2 rounded-full border border-(--primary)/20 bg-(--primary)/8 px-3 py-1.5 text-xs font-semibold text-(--primary)">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Make room for your next good idea
          </div>
          <h1 className="text-balance text-center lg:text-left text-5xl font-semibold leading-[1.08] tracking-tight lg:text-6xl">
            Your thoughts deserve a place to <span className="text-(--primary)">take shape.</span>
          </h1>
          <p className="mt-6 max-w-xl text-pretty text-base leading-7 text-(--text-muted) sm:text-lg sm:leading-8">
            Capture ideas, shape them into notes, and keep unfinished work close. Inkwell gives your thinking a calm, organized workspace.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={onRegister}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-(--primary) px-5 py-3 text-sm font-bold text-(--primary-contrast) shadow-xl transition hover:-translate-y-0.5 hover:bg-(--primary-hover) focus-ring"
            >
              Create account
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onExplore}
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-(--border-color) bg-(--bg-surface) px-5 py-3 text-sm font-semibold text-(--text-main) transition hover:bg-(--bg-surface-hover) focus-ring"
            >
              Explore as a guest
            </button>
          </div>

          <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-(--text-muted)">
            <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-(--primary)" aria-hidden="true" />Start without an account</span>
            <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-(--primary)" aria-hidden="true" />Drafts when you need them</span>
          </div>
        </div>

        <div className="motion-fade-up motion-delay-1 relative mx-auto w-full max-w-xl">
          <div className="absolute -inset-5 rounded-4xl bg-(--primary)/10 blur-2xl" aria-hidden="true" />
          <div className="relative overflow-hidden rounded-2xl border border-(--border-color) bg-(--bg-surface) shadow-2xl">
            <div className="flex items-center justify-between border-b border-(--border-color) px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-(--primary)/10 text-(--primary)">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-(--text-main)">Your workspace</p>
                  <p className="text-[11px] text-(--text-muted)">A little more room to think</p>
                </div>
              </div>
              <span className="rounded-full border border-(--primary)/25 bg-(--primary)/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-(--primary)">Draft</span>
            </div>

            <div className="grid min-h-76 sm:grid-cols-[0.8fr_1.2fr]">
              <div className="border-b border-(--border-color) p-4 sm:border-b-0 sm:border-r">
                <div className="mb-4 flex items-center gap-2 rounded-lg border border-(--border-color) bg-(--bg-card) px-3 py-2 text-[11px] text-(--text-muted)">
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  Find a note
                </div>
                <div className="rounded-xl border border-(--primary)/40 bg-(--primary)/8 p-3">
                  <p className="text-xs font-semibold text-(--text-main)">A garden of ideas</p>
                  <p className="mt-2 line-clamp-2 text-[11px] leading-5 text-(--text-muted)">Small things I want to remember, explore, and grow into something more…</p>
                  <span className="mt-3 inline-flex rounded-md bg-(--primary)/10 px-2 py-1 text-[10px] font-semibold text-(--primary)">Ideas</span>
                </div>
                <div className="mt-2 rounded-xl border border-transparent p-3">
                  <p className="text-xs font-semibold text-(--text-main)">Notes from the week</p>
                  <p className="mt-2 text-[11px] leading-5 text-(--text-muted)">A few observations and next steps…</p>
                </div>
              </div>

              <div className="p-5 sm:p-6">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-(--primary)">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  A note in progress
                </div>
                <h2 className="mt-5 text-xl font-semibold tracking-tight text-(--text-main) sm:text-2xl">A garden of ideas</h2>
                <div className="mt-4 flex flex-wrap gap-2">
                  {['Ideas', 'Personal'].map((tag) => (
                    <span key={tag} className="rounded-full border border-(--border-color) bg-(--bg-card) px-2.5 py-1 text-[10px] font-medium text-(--text-muted)">#{tag}</span>
                  ))}
                </div>
                <div className="mt-6 space-y-3 text-sm leading-6 text-(--text-main)">
                  <p>Not every thought needs to be finished today.</p>
                  <p className="border-l-2 border-(--primary)/60 pl-3 text-(--text-muted)">Catch it now. Come back when you’re ready.</p>
                </div>
                <div className="mt-8 flex items-center justify-between border-t border-(--border-color) pt-4 text-[11px] text-(--text-muted)">
                  <span>Saved as a draft</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-(--primary)" />All changes saved</span>
                </div>
              </div>
            </div>
          </div>
          <div className="absolute -bottom-5 -left-3 hidden items-center gap-2 rounded-xl border border-(--border-color) bg-(--bg-surface) px-3 py-2 text-xs font-medium text-(--text-main) shadow-xl sm:flex">
            <Check className="h-4 w-4 text-(--primary)" aria-hidden="true" />
            Your ideas, right where you left them
          </div>
        </div>
      </section>

      <section id="features" className="border-y border-(--border-color) bg-(--bg-surface)">
        <div className="mx-auto w-full max-w-7xl px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-(--primary)">Thoughtful by design</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-(--text-main) sm:text-4xl">From first thought to finished note.</h2>
            <p className="mt-4 text-sm leading-6 text-(--text-muted) sm:text-base">The essentials stay simple, so your ideas can take the lead.</p>
          </div>
          <div className="motion-stagger mt-10 grid gap-4 md:grid-cols-3">
            {features.map(({ icon: Icon, title, description }) => (
              <article key={title} className="rounded-2xl border border-(--border-color) bg-(--bg-card) p-6 transition hover:bg-(--bg-surface-hover)">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-(--primary)/15 bg-(--primary)/8 text-(--primary)">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-5 text-base font-semibold text-(--text-main)">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-(--text-muted)">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto flex w-full max-w-7xl flex-col items-start justify-between gap-6 px-5 py-14 sm:px-8 md:flex-row md:items-center lg:px-12 lg:py-16">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-(--text-main) sm:text-3xl">Make space for what’s next.</h2>
          <p className="mt-2 text-sm text-(--text-muted)">Start with a blank page. Your first note is just a thought away.</p>
        </div>
        <button
          type="button"
          onClick={onRegister}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-(--primary) px-5 py-3 text-sm font-bold text-(--primary-contrast) transition hover:bg-(--primary-hover) focus-ring"
        >
          Get started with Inkwell
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </section>

      <footer className="border-t border-(--border-color)">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-5 py-6 text-xs text-(--text-muted) sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
          <span>© {new Date().getFullYear()} Inkwell. A calmer space for your ideas.</span>
          <button type="button" onClick={onExplore} className="w-fit font-semibold text-(--text-main) hover:text-(--primary) focus-ring">
            Explore the workspace
          </button>
        </div>
      </footer>
    </main>
  );
}
