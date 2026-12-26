import type { ResearchBrief } from './types';
import { safeExternalUrl } from './validators';

export function briefToMarkdown(brief: ResearchBrief): string {
  const lines = [
    `# ${brief.title}`,
    '',
    `- **Saved:** ${new Date(brief.createdAt).toLocaleString()}`,
    `- **Source Commit:** \`${brief.sourceCommit.slice(0, 7)}\``,
    '',
    '## Summary',
    brief.summary,
    '',
  ];

  if (brief.note.trim()) {
    lines.push('## Notes', brief.note.trim(), '');
  }

  lines.push('## Cited Sources');
  for (const c of brief.citations) {
    const safeUrl = safeExternalUrl(c.url) || 'invalid-url';
    lines.push(`- **${c.name}** (\`${c.id}\`) — ${safeUrl}`);
  }

  lines.push('', '## Limitations', brief.limitations, '');
  return lines.join('\n');
}

export function downloadTextFile(filename: string, content: string, mime = 'text/markdown;charset=utf-8') {
  const cleanName = filename
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
    .replace(/^\.+/, '')
    .trim();
  const safeFilename = cleanName && cleanName !== '.md' ? cleanName : 'nova-report.md';
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFilename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
