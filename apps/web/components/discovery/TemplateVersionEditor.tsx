'use client';

import {
  updateTemplateVersion,
  createTemplateVersion,
  approveTemplateVersion,
} from '@/app/actions/templates';
import { TEMPLATE_VERSION_STATUS_LABELS } from '@platform/shared';
import { VersionEditor } from '@/components/editor/VersionEditor';
import type { TemplateRow, TemplateVersionRow } from './TemplatesList';

type SectionRow = { id: string; title: string; content: string };

function versionToMarkdown(version: TemplateVersionRow): string {
  const md = (version.content as { markdown?: string }).markdown;
  if (md !== undefined) return md;
  const items =
    (version.content as { sections?: SectionRow[] }).sections ??
    (version.content as { slides?: SectionRow[] }).slides ??
    [];
  return items.map((s) => `## ${s.title}\n\n${s.content}`).join('\n\n\n');
}

interface TemplateVersionEditorProps {
  template: TemplateRow;
}

export function TemplateVersionEditor({ template }: TemplateVersionEditorProps) {
  return (
    <VersionEditor
      versions={template.mvp_template_versions}
      toMarkdown={versionToMarkdown}
      statusLabels={TEMPLATE_VERSION_STATUS_LABELS}
      backHref="/discovery/templates"
      backLabel="Templates"
      saveVersion={updateTemplateVersion}
      createVersion={(fd) => createTemplateVersion(template.id, fd)}
      approveVersion={(versionId) => approveTemplateVersion(template.id, versionId)}
    />
  );
}
