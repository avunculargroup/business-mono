'use client';

import { useRouter } from 'next/navigation';
import { useFormStatus } from 'react-dom';
import { acknowledgeDisclosure } from '@/app/actions/disclosure';
import styles from './disclosure.module.css';

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={styles.submit} disabled={pending}>
      I have read the Service Statement
    </button>
  );
}

/**
 * The confirmation at the foot of the Service Statement.
 *
 * The action records the acknowledgement and returns; the navigation to the
 * Brief happens here. A redirect from inside a server action keeps the scroll
 * position, and the button sits at the bottom of a long document, so the Brief
 * opened partway down. `router.push` scrolls the new page to the top.
 */
export function AcknowledgeForm({
  documentId,
  documentVersion,
}: {
  documentId: string;
  documentVersion: string;
}) {
  const router = useRouter();

  async function acknowledge(formData: FormData) {
    await acknowledgeDisclosure(formData);
    router.push('/');
  }

  return (
    <form action={acknowledge} className={styles.form}>
      <input type="hidden" name="documentId" value={documentId} />
      <input type="hidden" name="documentVersion" value={documentVersion} />
      <Submit />
      <p className={styles.note}>
        We record the date, the version shown above, and the network address this
        confirmation came from.
      </p>
    </form>
  );
}
