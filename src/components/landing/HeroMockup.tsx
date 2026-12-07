import { BookOpen, Check, FileText, Search, Send } from 'lucide-react';

/** A picture of the workspace: a note on the left, and the same note about to be published. Decorative only. */

const DESTINATIONS = [
  { name: 'LinkedIn', selected: true },
  { name: 'X', selected: true },
  { name: 'Threads', selected: true },
  { name: 'Facebook', selected: false },
];

export function HeroMockup() {
  return (
    <div className="motion-fade-up motion-delay-1 relative mx-auto w-full max-w-xl" aria-hidden="true">
      <div className="absolute -inset-5 rounded-4xl bg-(--primary)/10 blur-2xl" />
      <div className="relative overflow-hidden rounded-2xl border border-(--border-color) bg-(--bg-surface) shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-(--border-color) px-5 py-4">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-(--primary)/10 text-(--primary)">
            <BookOpen className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-semibold text-(--text-main)">Your workspace</p>
            <p className="text-xs text-(--text-muted)">Private until you publish</p>
          </div>
        </div>

        <div className="grid sm:grid-cols-[0.8fr_1.2fr]">
          {/* On a phone the note list is left out, so the publishing part stays in view. */}
          <div className="hidden border-r border-(--border-color) p-4 sm:block">
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-(--border-color) bg-(--bg-card) px-3 py-2 text-xs text-(--text-muted)">
              <Search className="h-3.5 w-3.5" />
              Find a note
            </div>
            <div className="rounded-xl border border-(--primary)/40 bg-(--primary)/8 p-3">
              <p className="text-xs font-semibold text-(--text-main)">A garden of ideas</p>
              <p className="mt-2 line-clamp-2 text-xs leading-5 text-(--text-muted)">Small things I want to remember, explore, and grow into something more…</p>
            </div>
            <div className="mt-2 rounded-xl border border-transparent p-3">
              <p className="text-xs font-semibold text-(--text-main)">Notes from the week</p>
              <p className="mt-2 text-xs leading-5 text-(--text-muted)">A few observations and next steps…</p>
            </div>
          </div>

          <div className="p-5 sm:p-6">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-(--primary)">
              <FileText className="h-3.5 w-3.5" />
              A note in progress
            </div>
            <p className="mt-4 text-xl font-semibold tracking-tight text-(--text-main) sm:text-2xl">A garden of ideas</p>
            <div className="mt-4 space-y-3 text-sm leading-6 text-(--text-main)">
              <p>Not every thought needs to be finished today.</p>
              <p className="border-l-2 border-(--primary)/60 pl-3 text-(--text-muted)">
                Catch it now. Come back when you’re ready.
                <span className="landing-caret ml-0.5 inline-block h-4 w-px translate-y-0.5 bg-(--primary)" />
              </p>
            </div>
            <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-(--text-muted)">
              <span className="h-1.5 w-1.5 rounded-full bg-(--primary)" />
              All changes saved
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-(--border-color) bg-(--bg-card) px-5 py-4">
          <div className="flex flex-wrap gap-2">
            {DESTINATIONS.map(({ name, selected }, index) => (
              <span
                key={name}
                style={selected ? { animationDelay: `${700 + index * 220}ms` } : undefined}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${
                  selected
                    ? 'landing-pop border-(--primary)/40 bg-(--primary)/10 text-(--primary)'
                    : 'border-(--border-color) text-(--text-muted)'
                }`}
              >
                {selected && <Check className="h-3 w-3" />}
                {name}
              </span>
            ))}
          </div>
          <span style={{ animationDelay: '1.5s' }} className="landing-glow inline-flex items-center gap-1.5 rounded-lg bg-(--primary) px-3 py-1.5 text-xs font-semibold text-(--primary-contrast)">
            <Send className="h-3.5 w-3.5" />
            Publish to 3
          </span>
        </div>
      </div>
    </div>
  );
}
