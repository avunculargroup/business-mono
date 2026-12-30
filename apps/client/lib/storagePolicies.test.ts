import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Minute subscribers sign in, so they are `authenticated` to Supabase like the
 * team is. A storage policy that admits `authenticated` with no further test
 * opens its bucket to every subscriber, which is how the `reports` bucket came
 * to be readable and deletable by them. Each policy on storage.objects, as the
 * newest migration that defines it leaves it, has to name who it admits: a
 * team member, or a subscriber through a row they can already read.
 */
const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations/', import.meta.url));

/** Each named storage.objects policy, as the newest migration defines it. */
function storagePolicies(): Map<string, string> {
  const policies = new Map<string, string>();
  const files = readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  for (const file of files) {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
    for (const match of sql.matchAll(/CREATE POLICY\s+"([^"]+)"\s+ON\s+storage\.objects([\s\S]*?);/gi)) {
      policies.set(match[1]!, match[2]!);
    }
  }
  return policies;
}

describe('storage policies', () => {
  const policies = storagePolicies();

  it('finds the policies it checks', () => {
    expect(policies.size).toBeGreaterThan(10);
    expect(policies.has('reports_objects_select')).toBe(true);
  });

  it('admit no signed-in account without saying whose', () => {
    const open = [...policies]
      .filter(([, body]) => /\bTO\s+[^;]*\bauthenticated\b/i.test(body))
      .filter(([, body]) => !/is_team_member\(\)|current_client_account_id\(\)/.test(body))
      .map(([name]) => name);

    expect(open).toEqual([]);
  });
});
