import { createClient } from '@/lib/supabase/server';
import { getCompanyOptions, getTeamMemberOptions } from '@/lib/referenceData';
import { Card } from '@platform/ui/Card';
import { QuickAdd } from './QuickAdd';
import styles from './QuickAddCard.module.css';

/** Quick-add buttons, with the four picklists their slide-over forms need. */
export async function QuickAddCard() {
  const supabase = await createClient();
  const [companies, teamMembers, { data: activeProjects }, { data: allContacts }] =
    await Promise.all([
      getCompanyOptions(),
      getTeamMemberOptions(supabase),
      supabase.from('projects').select('id, name').eq('status', 'active'),
      supabase.from('contacts').select('id, first_name, last_name').order('first_name').limit(100),
    ]);

  return (
    <Card padding="sm">
      <div className={styles.quickAdd}>
        <QuickAdd
          companies={companies || []}
          teamMembers={teamMembers || []}
          projects={activeProjects || []}
          contacts={allContacts || []}
        />
      </div>
    </Card>
  );
}
