import type { Metadata } from 'next';
import { ContactLine, LegalPage } from '@/components/landing/LegalPage';
import { TRASH_RETENTION_DAYS } from '@/lib/trash';

export const metadata: Metadata = { title: 'Privacy · Inkwell' };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" updated="7 December 2026">
      <p>
        Inkwell is a notebook that can post to your social accounts. This page says what it keeps, why, and for how long.
        In short: your notes are private, and <strong>nothing is posted anywhere until you press Publish</strong>.
      </p>

      <h2>What we keep</h2>
      <ul>
        <li><strong>Your account:</strong> your email address, your name if you give one, and your password, stored only as a one-way hash. If you sign in with Google or another provider, we keep the account ID it gives us instead.</li>
        <li><strong>Your notes:</strong> their text, tags, and whether they are archived, drafts or in the trash.</li>
        <li><strong>Your settings:</strong> the colour theme and font you choose.</li>
        <li><strong>Sign-in sessions:</strong> so you stay signed in. A session ends after 15 minutes without activity.</li>
        <li><strong>Connected social accounts:</strong> the account name and the access token the platform gives us, encrypted. We use the token only to post a note you choose to publish, to the accounts you tick.</li>
        <li><strong>What you published:</strong> which note went to which account, when, and whether it worked.</li>
      </ul>

      <h2>What we don’t do</h2>
      <ul>
        <li>We don’t post, like, follow or read anything on your social accounts except when you press Publish.</li>
        <li>We don’t sell your data or show you ads.</li>
        <li>We don’t read your notes, except when you ask us to help with a problem.</li>
      </ul>

      <h2>Trying it without an account</h2>
      <p>
        Notes you write as a guest are tied to a cookie in your browser. If you create an account, they move to it.
        If you don’t, they are deleted about a month after the cookie expires.
      </p>

      <h2>How long we keep things</h2>
      <ul>
        <li>Notes in the trash are deleted for good after {TRASH_RETENTION_DAYS} days.</li>
        <li>Records of posts sent to the platforms’ paid APIs are kept for about 13 months, then deleted.</li>
        <li>Encrypted backups of the database are kept for 35 days.</li>
        <li>Everything else stays until you ask us to delete your account.</li>
      </ul>

      <h2>Who else handles your data</h2>
      <p>We use a few services to run Inkwell. Each gets only what it needs:</p>
      <ul>
        <li><strong>Vercel</strong> hosts the app.</li>
        <li><strong>Turso</strong> stores the database, in Ireland (EU).</li>
        <li><strong>Resend</strong> sends sign-in and verification emails.</li>
        <li><strong>Sentry</strong> receives error reports, with passwords, access tokens, cookies, email addresses and IP addresses removed.</li>
        <li><strong>LinkedIn, X, Threads and Facebook</strong> receive a note only when you publish it to them.</li>
      </ul>

      <h2>Cookies</h2>
      <p>
        Inkwell uses cookies only to keep you signed in and to remember guest notes. There are no tracking or advertising cookies.
        Your theme choice and unsaved drafts are kept in your browser’s local storage.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>Disconnect a social account at any time in Settings. You can also remove Inkwell’s access in that platform’s own settings.</li>
        <li>To get a copy of your notes, or to have your account and everything in it deleted, <ContactLine />.</li>
      </ul>
    </LegalPage>
  );
}
