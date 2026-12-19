'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import styles from './login.module.css';

type CodeAction = (
  previous: { message: string } | null,
  formData: FormData,
) => Promise<{ message: string }>;

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={styles.submit} disabled={pending}>
      {pending ? 'Checking' : 'Sign in with code'}
    </button>
  );
}

/**
 * The code from the sign-in email, for when the link would open somewhere
 * else: another device, or a mail app's own browser. `fields` carries what the
 * action needs besides the code (the address on /login, the invitation token on
 * /invite).
 */
export function CodeForm({ action, fields }: { action: CodeAction; fields: Record<string, string> }) {
  const [state, formAction] = useActionState(action, null);

  return (
    <form action={formAction} className={styles.codeForm}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <label className={styles.field}>
        <span className={styles.label}>Code from the email</span>
        <input
          className={`${styles.input} mono`}
          type="text"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,12}"
          maxLength={12}
          required
        />
      </label>
      <Submit />
      {state?.message ? (
        <p className={styles.message} role="status">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
