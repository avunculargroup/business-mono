import { ArticleMarkdown } from '@platform/ui/ArticleMarkdown';
import styles from './MarkdownRecordDisplay.module.css';

interface MarkdownRecordDisplayProps {
  content: string;
}

// Read-only markdown for company records and the newsletter review. Uses the
// shared ArticleMarkdown renderer instead of a read-only Tiptap editor, which
// kept ~147 kB gzipped of editor code on /content and /company just to show
// text. ArticleMarkdown steps headings down a level (## renders as h3), so the
// compact styles below target h3/h4 to keep the old look.
export function MarkdownRecordDisplay({ content }: MarkdownRecordDisplayProps) {
  return (
    <div className={styles.content}>
      <ArticleMarkdown className={styles.body}>{content}</ArticleMarkdown>
    </div>
  );
}
