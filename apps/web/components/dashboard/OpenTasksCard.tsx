import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getPrincipal } from '@/lib/repositories';
import { Card } from '@platform/ui/Card';
import { PriorityChip } from '@platform/ui/PriorityChip';
import { SkeletonLoader } from '@platform/ui/SkeletonLoader';
import { formatRelativeDate } from '@/lib/utils';
import styles from './OpenTasksCard.module.css';

function Header() {
  return (
    <div className={styles.widgetHeader}>
      <h2 className={styles.widgetTitle}>Open Tasks</h2>
      <Link href="/tasks" className={styles.viewAll}>View all →</Link>
    </div>
  );
}

/** The signed-in director's open tasks, up to eight. */
export async function OpenTasksCard() {
  // getPrincipal is cache()-wrapped: the layout already paid for this call.
  const [supabase, principal] = await Promise.all([createClient(), getPrincipal()]);

  const { data: openTasks } = await supabase
    .from('tasks')
    .select('*')
    .eq('assigned_to', principal!.userId)
    .in('status', ['todo', 'in_progress', 'blocked'])
    .order('priority', { ascending: true })
    .order('due_date', { ascending: true })
    .limit(8);

  return (
    <Card>
      <Header />
      {openTasks && openTasks.length > 0 ? (
        <div className={styles.tasksList}>
          {openTasks.map((task) => (
            <div key={task.id} className={styles.taskRow}>
              <div className={styles.taskInfo}>
                <Link href={`/tasks/${task.slug}`} className={styles.taskTitle}>{task.title}</Link>
                {task.related_contact_id && (
                  <span className={styles.taskContact}>Contact linked</span>
                )}
              </div>
              <PriorityChip priority={task.priority} />
              {task.due_date && (
                <span className={styles.dueDate}>{formatRelativeDate(task.due_date)}</span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className={styles.emptyText}>No open tasks</p>
      )}
    </Card>
  );
}

/** The card's own header with eight placeholder rows, so the title paints at once. */
export function OpenTasksCardSkeleton() {
  return (
    <Card>
      <Header />
      <SkeletonLoader lines={8} height="20px" />
    </Card>
  );
}
