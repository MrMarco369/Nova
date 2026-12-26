import type { ResearchBrief } from './types';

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
    lines.push(`- **${c.name}** (\`${c.id}\`) — ${c.url}`);
  }

  lines.push('', '## Limitations', brief.limitations, '');
  return lines.join('\n');
}

export function downloadTextFile(filename: string, content: string, mime = 'text/markdown;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
