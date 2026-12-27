export interface NoteLine {
  kind: 'heading' | 'item';
  text: string;
}

/** Reads the simple Markdown of a release: headings and lists, without links to commits. */
export function parseNotes(markdown: string): NoteLine[] {
  return markdown.split('\n').flatMap((line): NoteLine[] => {
    const [, marker = '', content = ''] = /^(#{3,}|[*-])\s+(.*)$/.exec(line.trim()) ?? [];
    const text = content
      .replace(/\s*\(\[[^\]]*\]\([^)]*\)\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\*\*|`/g, '')
      .trim();
    if (!text) return [];
    return [{ kind: marker.startsWith('#') ? 'heading' : 'item', text }];
  });
}
