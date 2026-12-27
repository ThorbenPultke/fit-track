import { expect, it } from 'vitest';
import { parseNotes } from './release-notes.ts';

it('keeps headings and changes and drops links', () => {
  const body = `## [0.4.0](https://example.org/compare) (2026-12-27)


### Features

* **web:** add training plans ([#8](https://example.org/8)) ([ca2b946](https://example.org/c))
`;
  expect(parseNotes(body)).toEqual([
    { kind: 'heading', text: 'Features' },
    { kind: 'item', text: 'web: add training plans' },
  ]);
});
