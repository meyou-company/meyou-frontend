import { describe, expect, it } from 'vitest';
import { liveMarkdown } from './lunaLiveMarkdown';
import { lunaMarkdownToHtml } from './lunaMarkdown';
import { createSseReader } from './lunaSse';

const html = (text) => lunaMarkdownToHtml(liveMarkdown(text));

describe('liveMarkdown', () => {
  it.each([
    ['a **bo', '<p>a <strong>bo</strong></p>'],
    ['a **bold*', '<p>a <strong>bold</strong></p>'],
    ['a **', '<p>a</p>'],
    ['a *em', '<p>a <em>em</em></p>'],
    ['5 * 3', '<p>5 * 3</p>'],
    ['run `npm i', '<p>run <code>npm i</code></p>'],
    ['see [the site](https://lun', '<p>see the site</p>'],
    ['see [the si', '<p>see the si</p>'],
    ['one\n-', '<p>one</p>'],
    ['one\n\n##', '<p>one</p>'],
    ['- one\n- **tw', '<ul><li>one</li><li><strong>tw</strong></li></ul>'],
    ['text\n``', '<p>text</p>'],
    ['done **bold** text', '<p>done <strong>bold</strong> text</p>'],
  ])('shows %j without open marks', (text, expected) => {
    expect(html(text)).toBe(expected);
  });

  it('keeps unfinished code as it is', () => {
    const code = '```js\nconst a = `x` + "**";\n- [y](';
    expect(liveMarkdown(code)).toBe(code);
    expect(liveMarkdown('```js\na\n``')).toBe('```js\na');
    expect(html('```js\na\n```\nthen **b')).toContain('<strong>b</strong>');
  });

  it('shows a table only when its columns are known', () => {
    for (const part of ['| a', '| a | b |', '| a | b |\n', '| a | b |\n|-', '| a | b |\n|---|']) {
      expect(html(part), part).toBe('');
    }
    expect(html('| a | b |\n|---|---|\n| 1')).toContain('<table>');
  });

  it('never loses text: every prefix of an answer keeps the finished lines', () => {
    const answer = '# Title\n\nText **bold** and `code`.\n\n1. one\n2. two\n\n```js\nlet a;\n```\nEnd.';
    const finished = [];
    for (let i = 1; i <= answer.length; i += 1) {
      const shown = html(answer.slice(0, i));
      if (answer.slice(0, i).endsWith('\n\n1')) finished.push('Title', 'bold', 'code');
      for (const word of finished) expect(shown).toContain(word);
      expect(shown).not.toMatch(/\*\*|```/);
    }
  });
});

describe('createSseReader', () => {
  it('reads events cut at any place and skips heartbeats', () => {
    const source = ': ok\n\nevent: delta\ndata: {"text":"a\\nб"}\n\n: ok\n\nevent: done\ndata: {"outcome":"complete"}\n\n';
    for (let size = 1; size < 20; size += 1) {
      const events = [];
      const read = createSseReader((event) => events.push(event));
      for (let i = 0; i < source.length; i += size) read(source.slice(i, i + size));
      expect(events).toEqual([
        { event: 'delta', data: { text: 'a\nб' } },
        { event: 'done', data: { outcome: 'complete' } },
      ]);
    }
  });
});
