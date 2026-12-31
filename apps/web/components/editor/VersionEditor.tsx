'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { useEditor, EditorContent } from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';
import { Markdown } from 'tiptap-markdown';
import { Button } from '@platform/ui/Button';
import { StatusChip } from '@platform/ui/StatusChip';
import { useToast } from '@platform/ui/ToastProvider';
import { RichTextToolbar } from './RichTextToolbar';
import styles from './VersionEditor.module.css';

const VERSION_STATUS_COLORS: Record<string, 'success' | 'warning' | 'neutral'> = {
  approved:   'success',
  draft:      'warning',
  deprecated: 'neutral',
};

export interface EditableVersion {
  id: string;
  version_number: number;
  status: string;
  content: Record<string, unknown>;
}

type ActionResult = { error?: string };

/**
 * Markdown editor for a versioned record (docs, MVP templates): pick a
 * version, edit a draft, approve it, or fork an approved one into a new
 * draft. Each record type passes its own server actions and labels.
 */
export interface VersionEditorProps<V extends EditableVersion> {
  versions: V[];
  toMarkdown: (version: V) => string;
  statusLabels: Record<string, string>;
  backHref: string;
  backLabel: string;
  saveVersion: (versionId: string, content: Record<string, unknown>) => Promise<ActionResult>;
  createVersion: (formData: FormData) => Promise<ActionResult & { version_number?: number }>;
  approveVersion: (versionId: string) => Promise<ActionResult>;
}

export function VersionEditor<V extends EditableVersion>({
  versions,
  toMarkdown,
  statusLabels,
  backHref,
  backLabel,
  saveVersion,
  createVersion,
  approveVersion,
}: VersionEditorProps<V>) {
  const sortedVersions = useMemo(
    () => [...versions].sort((a, b) => b.version_number - a.version_number),
    [versions],
  );
  const latest = sortedVersions[0] ?? null;

  const [selectedVersionId, setSelectedVersionId] = useState(latest?.id ?? null);
  const [savedContent, setSavedContent] = useState(() =>
    latest ? toMarkdown(latest) : '',
  );
  const [editorContent, setEditorContent] = useState(() =>
    latest ? toMarkdown(latest) : '',
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const router = useRouter();
  const { success, error } = useToast();

  const editor = useEditor({
    extensions: [
      StarterKit,
      Markdown.configure({ html: false, tightLists: true }),
    ],
    content: latest ? toMarkdown(latest) : '',
    onUpdate: ({ editor: e }) => {
      const md = e.storage.markdown.getMarkdown() as string;
      setEditorContent(md);
    },
  });

  const selectedVersion = sortedVersions.find((v) => v.id === selectedVersionId) ?? null;
  const isDraft   = selectedVersion?.status === 'draft';
  const isDirty   = editorContent !== savedContent;
  const wordCount = editorContent.trim() ? editorContent.trim().split(/\s+/).length : 0;

  // Keep editor editability in sync with version status
  if (editor && editor.isEditable !== isDraft) {
    editor.setEditable(isDraft);
  }

  const handleVersionChange = (versionId: string) => {
    const version = sortedVersions.find((v) => v.id === versionId) ?? null;
    if (!version) return;
    setSelectedVersionId(version.id);
    const content = toMarkdown(version);
    setEditorContent(content);
    setSavedContent(content);
    editor?.commands.setContent(content);
  };

  const handleSave = async () => {
    if (!selectedVersion || !isDraft) return;
    setIsSubmitting(true);
    const result = await saveVersion(selectedVersion.id, { markdown: editorContent });
    setIsSubmitting(false);
    if (result.error) { error(result.error); return; }
    setSavedContent(editorContent);
    success('Draft saved');
    router.refresh();
  };

  const handleFork = async () => {
    if (!selectedVersion) return;
    setIsSubmitting(true);
    const fd = new FormData();
    fd.set('content', JSON.stringify({ markdown: editorContent }));
    const result = await createVersion(fd);
    setIsSubmitting(false);
    if (result.error) { error(result.error); return; }
    success(`Version ${result.version_number} created as draft`);
    router.refresh();
  };

  const handleApprove = async () => {
    if (!selectedVersion) return;
    setIsSubmitting(true);
    const result = await approveVersion(selectedVersion.id);
    setIsSubmitting(false);
    if (result.error) { error(result.error); return; }
    success('Version approved');
    router.refresh();
  };

  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <Link href={backHref} className={styles.backLink}>
          <ChevronLeft size={15} strokeWidth={1.5} />
          {backLabel}
        </Link>
        <div className={styles.toolbarDivider} />
        {sortedVersions.length > 0 && (
          <select
            className={styles.versionSelect}
            value={selectedVersionId ?? ''}
            onChange={(e) => handleVersionChange(e.target.value)}
            aria-label="Select version"
          >
            {sortedVersions.map((v) => (
              <option key={v.id} value={v.id}>
                v{v.version_number} — {v.status}
              </option>
            ))}
          </select>
        )}
        {selectedVersion && (
          <StatusChip
            label={statusLabels[selectedVersion.status] ?? selectedVersion.status}
            color={VERSION_STATUS_COLORS[selectedVersion.status] ?? 'neutral'}
          />
        )}
        <div className={styles.toolbarSpacer} />
        {isDraft && (
          <Button variant="ghost" size="sm" onClick={handleApprove} loading={isSubmitting}>
            Approve
          </Button>
        )}
        {isDraft ? (
          <Button
            variant="primary"
            size="sm"
            onClick={handleSave}
            loading={isSubmitting}
            disabled={!isDirty}
          >
            Save
          </Button>
        ) : (
          <Button variant="primary" size="sm" onClick={handleFork} loading={isSubmitting}>
            Save as new draft
          </Button>
        )}
      </div>

      {selectedVersion ? (
        <div className={styles.editorWrapper}>
          {isDraft && <RichTextToolbar editor={editor} />}
          <div className={styles.editorScroll}>
            <EditorContent editor={editor} className={styles.editorContent} />
            <div className={styles.wordCount}>
              {wordCount} {wordCount === 1 ? 'word' : 'words'}
            </div>
          </div>
        </div>
      ) : (
        <div className={styles.empty}>
          No versions yet. Go back to create one.
        </div>
      )}
    </div>
  );
}
