import { describe, expect, it } from 'vitest';
import { conversationAge, filterConversations, groupConversations, searchSnippet, splitMatches } from './lunaHistory';

const NOW = new Date(2026, 2, 31, 9, 0);
const at = (month, day, hour = 12) => new Date(2026, month, day, hour).toISOString();

describe('luna history helpers', () => {
  it('groups by calendar day, keeps the order and survives bad dates', () => {
    const list = [at(2, 31, 1), at(2, 30, 23), at(2, 25), at(2, 24), null].map((updatedAt, id) => ({ id, updatedAt }));
    expect(groupConversations(list, NOW).map((g) => [g.age, g.items.map((i) => i.id)])).toEqual([
      ['today', [0]],
      ['yesterday', [1]],
      ['week', [2]],
      ['earlier', [3, 4]],
    ]);
    expect(conversationAge(at(3, 1), NOW)).toBe('today'); // a clock that is a little ahead
  });

  it('filters by title, last message and the untitled name', () => {
    const list = [{ id: 1, title: 'Поїздка' }, { id: 2, title: 'A', preview: 'рецепт БОРЩУ' }, { id: 3 }];
    const ids = (q) => filterConversations(list, q, 'Нова розмова').map((i) => i.id);
    expect(ids('борщу')).toEqual([2]);
    expect(ids('нова')).toEqual([3]);
    expect(ids('  ')).toEqual([1, 2, 3]);
  });

  it('marks matches literally, without a regular expression from the user', () => {
    expect(splitMatches('a (b) A', 'a')).toEqual(['', 'a', ' (b) ', 'A', '']);
    expect(splitMatches('1+1 (x', '(x')).toEqual(['1+1 ', '(x', '']);
    expect(splitMatches('abc', '')).toEqual(['abc']);
    expect(() => splitMatches('x', '[-/\\^$.*+?{}|')).not.toThrow();
  });

  it('starts the snippet shortly before the match', () => {
    const text = `${'word '.repeat(40)}\nneedle here`;
    const snippet = searchSnippet(text, 'NEEDLE');
    expect(snippet.startsWith('…word')).toBe(true);
    expect(snippet.indexOf('needle')).toBeLessThan(45);
    expect(searchSnippet('# Plan\n**bold** text', 'bold')).toBe('Plan bold text');
    expect(searchSnippet('a **b**', '**b')).toBe('a **b**');
    expect(searchSnippet('short needle', 'needle')).toBe('short needle');
  });
});
