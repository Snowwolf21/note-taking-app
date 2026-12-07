import type { Metadata } from 'next';
import Link from 'next/link';
import { ContactLine, LegalPage } from '@/components/landing/LegalPage';

export const metadata: Metadata = { title: 'Terms · Inkwell' };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" updated="7 December 2026">
      <p>By using Inkwell you agree to these terms. They are short on purpose.</p>

      <h2>Your notes are yours</h2>
      <p>
        You own what you write. We store it only to show it back to you and, when you press Publish, to send it to the
        accounts you choose. See the <Link href="/privacy" className="underline underline-offset-2">privacy page</Link> for details.
      </p>

      <h2>Publishing</h2>
      <ul>
        <li>You are responsible for what you publish, and it must follow the rules of each platform you post to.</li>
        <li>Connect only accounts you are allowed to post for.</li>
        <li>A platform can refuse or remove a post, or change what its API allows. Inkwell can’t control that.</li>
      </ul>

      <h2>Fair use</h2>
      <ul>
        <li>Don’t use Inkwell for spam, abuse, or anything illegal.</li>
        <li>Don’t try to break, overload or get around the limits of the service.</li>
        <li>We may suspend an account that does these things.</li>
      </ul>

      <h2>The service</h2>
      <p>
        We work to keep Inkwell running and your notes safe, with regular backups, but we can’t promise it will never be
        unavailable or lose data. Keep your own copy of anything you can’t afford to lose. Inkwell is provided as it is,
        and to the extent the law allows, we aren’t liable for losses from using it.
      </p>

      <h2>Changes and leaving</h2>
      <p>
        If these terms change, the date at the top will change too. You can stop using Inkwell at any time; to have your
        account deleted, <ContactLine />.
      </p>
    </LegalPage>
  );
}
