import type { Metadata } from 'next';
import { Lockup } from '@/components/Lockup';
import { LoginForm } from './LoginForm';
import styles from './login.module.css';

export const metadata: Metadata = { title: 'Sign in' };

/**
 * Sign in. There is no sign-up form, here or anywhere.
 *
 * Access is invite-only: a founder provisions an account and the subscriber
 * receives an invitation. The page says so plainly rather than leaving someone
 * hunting for a "create account" link that does not exist.
 */
/** Why the last link did not sign anyone in, from `/auth/confirm` or `/auth/callback`. */
const ERRORS: Record<string, string> = {
  link: 'That link has expired or was already used. Send a new one below, or enter the code from the email.',
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string }>;
}) {
  const { error } = (await searchParams) ?? {};
  const notice = error ? ERRORS[error] : undefined;

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <header className={styles.header}>
          {/* The BTS mark above the stacked lockup: the parent brand at the
              door, as the top bar carries it inside. Decorative, because the
              lockup beside it already names both. Plain <img> as in Nav. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/bts-logo.svg" alt="" width={40} height={40} className={styles.mark} />
          <Lockup variant="stacked" />
        </header>

        <h1 className={styles.title}>Sign in</h1>
        <p className={styles.lede}>
          Enter the email address your invitation went to and we will send you a sign-in link.
          No password needed.
        </p>

        {notice ? (
          <p className={styles.notice} role="alert">
            {notice}
          </p>
        ) : null}

        <LoginForm />

        <p className={styles.note}>
          Minute is by invitation. To ask about a subscription, contact Bitcoin Treasury
          Solutions.
        </p>
      </div>
    </div>
  );
}
