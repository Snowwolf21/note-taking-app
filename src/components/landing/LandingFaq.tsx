import { ChevronDown } from 'lucide-react';

/** The questions people ask before signing up. Each answer must stay true to what the app does. */
const QUESTIONS = [
  {
    question: 'Is it free?',
    answer: 'Yes. Writing, publishing and connecting accounts are all free.',
  },
  {
    question: 'Will Inkwell post anything without me?',
    answer: 'No. Nothing is posted until you press Publish on a note and choose the accounts it goes to. Your notes are private until then.',
  },
  {
    question: 'Can I change the post for each platform?',
    answer:
      'Not yet: every account you choose gets the same text, the note’s title and its content, with formatting turned into plain text. X allows 280 characters and Threads 500, so a note that is too long for one of them is not sent there, and you’re told why.',
  },
];

export function LandingFaq() {
  return (
    <section aria-labelledby="faq-title" className="mx-auto w-full max-w-7xl px-5 pt-16 sm:px-8 lg:px-12 lg:pt-20">
      <div className="landing-reveal max-w-3xl">
        <h2 id="faq-title" className="text-2xl font-semibold tracking-tight text-(--text-main) sm:text-3xl">Questions</h2>
        <div className="mt-6 divide-y divide-(--border-color) border-y border-(--border-color)">
          {QUESTIONS.map(({ question, answer }) => (
            <details key={question} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-lg py-3 text-base font-semibold text-(--text-main) focus-ring [&::-webkit-details-marker]:hidden">
                {question}
                <ChevronDown className="h-4 w-4 shrink-0 text-(--text-muted) transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="pb-5 text-sm leading-6 text-(--text-muted)">{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
