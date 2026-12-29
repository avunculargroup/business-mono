'use client';

import {
  updateDocumentVersion,
  createDocumentVersion,
  approveDocumentVersion,
} from '@/app/actions/documents';
import { DOCUMENT_VERSION_STATUS_LABELS } from '@platform/shared';
import { VersionEditor } from '@/components/editor/VersionEditor';
import type { DocumentRow, DocumentVersionRow } from './DocsList';

function versionToMarkdown(version: DocumentVersionRow): string {
  const md = (version.content as { markdown?: string }).markdown;
  return md ?? '';
}

interface DocVersionEditorProps {
  document: DocumentRow;
}

export function DocVersionEditor({ document }: DocVersionEditorProps) {
  return (
    <VersionEditor
      versions={document.document_versions}
      toMarkdown={versionToMarkdown}
      statusLabels={DOCUMENT_VERSION_STATUS_LABELS}
      backHref="/docs"
      backLabel="Docs"
      saveVersion={updateDocumentVersion}
      createVersion={(fd) => createDocumentVersion(document.id, fd)}
      approveVersion={(versionId) => approveDocumentVersion(document.id, versionId)}
    />
  );
}
