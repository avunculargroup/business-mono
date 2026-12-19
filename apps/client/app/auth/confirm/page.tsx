import type { Metadata } from 'next';
import { Lockup } from '@/components/Lockup';
import { confirmLink } from '@/app/actions/confirm';
import styles from '../../login/login.module.css';

export const metadata: Metadata = { title: 'Sign in' };

/**
 * Where an emailed sign-in link lands.
 *
 * This page verifies nothing. Opening it only renders a button, and the button
 * posts the token to `confirmLink`. Mail security scanners (Safe Links in
 * Microsoft 365 is the common one) fetch every link in a message before the
 * reader sees it; if a GET here spent the token, a CFO behind one would never
 * get a working link. A scanner does not press buttons.
 *
 * Outside both gates: `/auth` is a public prefix in `lib/gates.ts`.
 */
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string; invite?: string }>;
}) {
  const { token_hash: tokenHash = '', type = '', invite = '' } = await searchParams;

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <header className={styles.header}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/bts-logo.svg" alt="" width={40} height={40} className={styles.mark} />
          <Lockup variant="stacked" />
        </header>

        <h1 className={styles.title}>{invite ? 'Accept your invitation' : 'Sign in to Minute'}</h1>

        {tokenHash ? (
          <>
            <p className={styles.lede}>One more step: continue to sign in on this device.</p>
            <form action={confirmLink}>
              <input type="hidden" name="token_hash" value={tokenHash} />
              <input type="hidden" name="type" value={type} />
              {invite ? <input type="hidden" name="invite" value={invite} /> : null}
              <button type="submit" className={styles.submit}>
                Continue to Minute
              </button>
            </form>
            <p className={styles.note}>
              If this opened inside your mail app, you can open it in your usual browser first, so
              you stay signed in there. The link works once.
            </p>
          </>
        ) : (
          <p className={styles.lede}>
            This link is incomplete. <a href="/login">Send a new sign-in link</a>.
          </p>
        )}
      </div>
    </div>
  );
}
