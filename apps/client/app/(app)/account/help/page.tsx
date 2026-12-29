import type { Metadata } from 'next';
import Link from 'next/link';
import { HelpChoices } from '@/components/feedback/HelpChoices';
import { requireClientEdition } from '@/lib/client-editions/resolve';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import { noteVisit } from '@/lib/usage';
import page from '@/components/Page.module.css';
import styles from './help.module.css';

export const metadata: Metadata = { title: 'Help and feedback' };

/**
 * Help and feedback, linked from Account and from the shell's footer.
 *
 * Taps for a problem or for what to cover next, and the support and
 * complaints contacts for anything said in words. Minute holds no words a
 * subscriber writes: section 3 of the Service Statement says it has no
 * facility to, and an email goes to BTS outside Minute. The contacts come
 * from `company_profile`, the same fields the Service Statement's section 11
 * resolves, so the two cannot disagree.
 */
export default async function HelpPage() {
  const [repositories, edition] = await Promise.all([
    requireClientRepositories(),
    requireClientEdition(),
  ]);
  noteVisit(repositories, 'account');
  const profile = await repositories.compliance.profile(readContext());

  const supportEmail = profile?.public_email || null;
  const complaints = {
    contact: profile?.complaints_contact || null,
    email: profile?.complaints_email || null,
    phone: profile?.complaints_phone || null,
  };

  return (
    <>
      <Link href="/account" className={page.lede}>
        ← Account
      </Link>

      <header className={page.header}>
        <h1 className={page.title}>Help and feedback</h1>
        <p className={page.lede}>{edition.copy.ledes.help}</p>
      </header>

      <HelpChoices />

      <section className={page.section}>
        <h2 className={page.sectionTitle}>Write to us</h2>
        {supportEmail ? (
          <p className={styles.contact}>
            <a href={`mailto:${supportEmail}?subject=Minute`}>{supportEmail}</a>
          </p>
        ) : (
          <p className={styles.note}>The support address is not set yet.</p>
        )}
        <p className={styles.note}>
          Please write about Minute itself, and leave out details of your fund or your own
          circumstances. Minute gives general information only.
        </p>
      </section>

      <section className={page.section}>
        <h2 className={page.sectionTitle}>Making a complaint</h2>
        {complaints.contact || complaints.email || complaints.phone ? (
          <ul className={styles.list}>
            {complaints.contact ? <li>{complaints.contact}</li> : null}
            {complaints.email ? (
              <li>
                <a href={`mailto:${complaints.email}`}>{complaints.email}</a>
              </li>
            ) : null}
            {complaints.phone ? <li>{complaints.phone}</li> : null}
          </ul>
        ) : (
          <p className={styles.note}>The complaints contact is not set yet.</p>
        )}
        <p className={styles.note}>Section 11 of the Service Statement sets out how we handle complaints.</p>
      </section>
    </>
  );
}
