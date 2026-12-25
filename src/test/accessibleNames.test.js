/** Static guard: a button or link with only an icon needs a name, an image needs `alt`. */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from '@babel/parser';
import { expect, it } from 'vitest';

const ROOT = path.resolve('src');
// `NavBtn` is not rendered anywhere.
const UNUSED = ['components/FirstPage/FirstPageView.jsx NavBtn'];
const CONTROLS = new Set(['button', 'a', 'Link', 'NavLink']);
const SKIPPED_KEYS = new Set(['loc', 'leadingComments', 'trailingComments', 'innerComments', 'extra']);

const files = fs
  .readdirSync(ROOT, { recursive: true })
  .map(String)
  .filter((file) => file.endsWith('.jsx') && !file.includes('.test.'));

function unnamed(file) {
  const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const code = (node) => (node ? source.slice(node.start, node.end) : '');
  const found = [];

  const visit = (node, owner) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((child) => visit(child, owner));
      return;
    }
    const scope = node.type === 'FunctionDeclaration' ? node.id?.name : owner;
    if (node.type === 'JSXElement') {
      const { name, attributes } = node.openingElement;
      const names = new Set(attributes.map((attr) => (attr.type === 'JSXSpreadAttribute' ? '...' : code(attr.name))));
      const has = (...list) => list.some((attr) => names.has(attr));
      const where = `${file.split(path.sep).join('/')} ${scope ?? ''}`.trim();
      const line = `${where}:${node.loc.start.line} <${code(name)}>`;
      if (UNUSED.includes(where)) return;
      if (code(name) === 'img' && !has('alt', '...')) found.push(line);
      if (CONTROLS.has(code(name)) && !has('aria-label', 'aria-labelledby', 'title', 'aria-hidden', '...')) {
        const text = node.children
          .map(code)
          .join('')
          .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
          .replace(/<[A-Za-z][^>]*?alt=(\{[^}]+\}|"[^"]+")[^>]*>/g, 'image')
          .replace(/<[^>]*>/g, '');
        if (!/[^✕✖✓✎⚙☰⏸▶◀⏮⏭✉×+\-‹›<>…⋯⋮•\s]/u.test(text)) found.push(line);
      }
    }
    Object.keys(node).forEach((key) => {
      if (!SKIPPED_KEYS.has(key)) visit(node[key], scope);
    });
  };
  visit(parse(source, { sourceType: 'module', plugins: ['jsx'] }).program);
  return found;
}

it('icon buttons, links and images have a name', () => {
  expect(files.length).toBeGreaterThan(100);
  expect(files.flatMap(unnamed)).toEqual([]);
}, 30_000);
