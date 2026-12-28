import type { Metadata } from 'next';
import { mailjetKeysFromEnv } from '@/lib/newsletter/mailjetCampaign';
import { readUnsubToken } from '@/lib/newsletter/unsubscribeToken';
import { unsubscribe } from './actions';
import { maskEmail } from './maskEmail';
import styles from './unsubscribe.module.css';

// The Treasury Block's own unsubscribe page, linked from every issue's footer.
// Public (middleware lets /unsubscribe through without sign-in). Opening the
// link changes nothing; the reader presses Unsubscribe to leave the list.

export const metadata: Metadata = {
  title: 'Unsubscribe · The Treasury Block',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

const CONTACT = 'news@btreasury.com.au';

type Props = { searchParams: Promise<{ t?: string; state?: string }> };

export default async function UnsubscribePage({ searchParams }: Props) {
  const { t = '', state } = await searchParams;
  const keys = mailjetKeysFromEnv();
  const reader = keys ? readUnsubToken(t, keys.secretKey) : null;

  let heading: string;
  let content: React.ReactNode;
  if (state === 'done' && reader) {
    heading = "You're unsubscribed";
    content = (
      <p className={styles.text}>
        {maskEmail(reader.email)} won&apos;t get The Treasury Block any more. If that was a mistake, you can sign up
        again at <a className={styles.link} href="https://btreasury.com.au">btreasury.com.au</a>.
      </p>
    );
  } else if (state === 'failed' && reader) {
    heading = "That didn't go through";
    content = (
      <>
        <p className={styles.text}>Something went wrong on our side. You can try again, or email us and we&apos;ll take you off the list.</p>
        <UnsubscribeForm token={t} />
        <p className={styles.text}>
          <a className={styles.link} href={`mailto:${CONTACT}?subject=Unsubscribe`}>{CONTACT}</a>
        </p>
      </>
    );
  } else if (reader) {
    heading = 'Unsubscribe from The Treasury Block?';
    content = (
      <>
        <p className={styles.text}>
          {maskEmail(reader.email)} will stop getting the weekly email. Nothing else changes.
        </p>
        <UnsubscribeForm token={t} />
      </>
    );
  } else {
    heading = "This link can't unsubscribe you";
    content = (
      <p className={styles.text}>
        It&apos;s missing the code that says who it&apos;s for. Email{' '}
        <a className={styles.link} href={`mailto:${CONTACT}?subject=Unsubscribe`}>{CONTACT}</a> from the address that
        gets The Treasury Block, and we&apos;ll take you off the list.
      </p>
    );
  }

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <div className={styles.band}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={styles.mark} src="/email-assets/treasury-block.gif" alt="" width={48} height={48} />
          <div className={styles.rule} />
          <div className={styles.ruleDim} style={{ marginTop: 3 }} />
          <p className={styles.name}>The Treasury Block</p>
          <div className={styles.ruleDim} />
          <div className={styles.rule} style={{ marginTop: 3 }} />
          <p className={styles.tagline}>Bitcoin for Australian balance sheets</p>
        </div>
        <div className={styles.body}>
          <h1 className={styles.title}>{heading}</h1>
          {content}
        </div>
        <div className={styles.footer}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/email-assets/bts-logo.png" alt="" width={36} height={36} />
          Bitcoin Treasury Solutions
        </div>
      </div>
    </main>
  );
}

function UnsubscribeForm({ token }: { token: string }) {
  return (
    <form action={unsubscribe} style={{ marginBottom: 18 }}>
      <input type="hidden" name="t" value={token} />
      <button type="submit" className={styles.button}>
        Unsubscribe
      </button>
    </form>
  );
}
