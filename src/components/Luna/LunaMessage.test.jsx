import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LunaMessage from './LunaMessage';
import { LunaHistorySheet, LunaSearchSheet } from './LunaSheets';
import { useLunaStore } from '../../zustand/useLunaStore';
import { copyText } from '../../utils/copyText';
import { lunaMarkdownToHtml } from '../../utils/lunaMarkdown';

vi.mock('react-i18next', async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));

const answer = { id: 'a1', role: 'assistant', text: 'Text **bold**\n\n```js\nconst a = "<b>";\n  b();\n```' };

describe('LunaMessage', () => {
  beforeEach(() => useLunaStore.getState().resetSession());

  it('copies the whole answer as it was written', () => {
    const onCopy = vi.fn();
    render(<LunaMessage msg={answer} onCopy={onCopy} />);
    fireEvent.click(screen.getByRole('button', { name: 'luna.copy' }));
    expect(onCopy).toHaveBeenCalledWith(answer.text);
  });

  it('copies only the code of its block', () => {
    const onCopy = vi.fn();
    render(<LunaMessage msg={answer} onCopy={onCopy} />);
    fireEvent.click(screen.getByRole('button', { name: 'luna.copyCode' }));
    expect(onCopy.mock.calls).toEqual([['const a = "<b>";\n  b();']]);
  });

  it('has no copy button on own messages', () => {
    render(<LunaMessage msg={{ ...answer, role: 'user', text: 'hi' }} onCopy={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('asks for a new photo link once, then offers a manual retry', async () => {
    const renewPhoto = vi.fn().mockResolvedValue(false);
    useLunaStore.setState({ renewPhoto });
    const { container } = render(
      <LunaMessage msg={{ id: 'p', role: 'user', imageUrl: 'https://x.test/1' }} onCopy={vi.fn()} />,
    );
    fireEvent.error(container.querySelector('img'));
    await waitFor(() => expect(screen.getByText('luna.photoUnavailable')).toBeTruthy());
    expect(renewPhoto.mock.calls).toEqual([['p', 'https://x.test/1', { manual: false }]]);
    renewPhoto.mockResolvedValue(true);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'luna.retry' })));
    expect(renewPhoto.mock.calls[1][2]).toEqual({ manual: true });
    expect(container.querySelector('img')).toBeTruthy();
  });
});

describe('answers as HTML', () => {
  const TAGS = new Set(
    'DIV SPAN BUTTON PRE CODE P BR STRONG EM DEL A H1 H2 H3 H4 H5 H6 HR UL OL LI BLOCKQUOTE TABLE THEAD TBODY TR TH TD svg rect path'.split(' '),
  );
  const PARTS = [
    '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<svg/onload=alert(1)>', '"><iframe src=//e>', "' onclick='x",
    '[a](javascript:alert(1))', '[a](JaVa\tScript:alert(1))', '[a](data:text/html,x)', '[a](https://ok.test/"onmouseover="x)',
    '[`](https://e.test/`)', '[x](https://a@b.test)', 'https://e.test/<b>', 'https://e.test/"x', '`', '```', '```x"y\n', '|', '\n|--|--|\n',
    '\n', '\n> ', '\n- ', '\n1. ', '**', '*', '__', '_', '~~', '\\', '\u0000', '\u00000\u0000', '&lt;', '](', '[', '# ', 'text', ' ',
  ];

  it('never produce markup, handlers or addresses other than the known ones', () => {
    let seed = 7;
    const random = (n) => (seed = (seed * 16807) % 2147483647) % n;
    const box = document.createElement('div');
    for (let i = 0; i < 4000; i += 1) {
      const source = Array.from({ length: 1 + random(12) }, () => PARTS[random(PARTS.length)]).join('');
      box.innerHTML = lunaMarkdownToHtml(source, { copyCode: 'Copy', table: 'Table' });
      for (const el of box.querySelectorAll('*')) {
        expect(TAGS.has(el.tagName), `${el.tagName} from ${JSON.stringify(source)}`).toBe(true);
        for (const { name, value } of el.attributes) {
          expect(name, JSON.stringify(source)).toMatch(
            /^(class|dir|tabindex|role|aria-label|type|data-luna-copy-code|start|style|href|target|rel|title)$/,
          );
          if (name === 'href') expect(value).toMatch(/^(https?:\/\/|mailto:)/i);
          if (name === 'style') expect(value).toMatch(/^counter-reset:luna-step \d+$/);
          if (name === 'rel') expect(value).toBe('noopener noreferrer');
        }
      }
    }
  });
});

describe('copyText', () => {
  it('falls back when the Clipboard API is refused, and reports a failure', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    let copied;
    document.execCommand = vi.fn(() => {
      copied = document.activeElement.value;
      return true;
    });
    expect(await copyText('a\nb')).toBe(true);
    expect(copied).toBe('a\nb');
    document.execCommand = vi.fn(() => false);
    expect(await copyText('x')).toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
    delete document.execCommand;
    vi.unstubAllGlobals();
  });
});

describe('Luna sheets', () => {
  beforeEach(() => useLunaStore.getState().resetSession());

  it('marks the open conversation and filters the list', () => {
    const conversations = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Eps', 'Zeta'].map((title, i) => ({
      id: `c${i}`,
      title,
      updatedAt: new Date().toISOString(),
    }));
    useLunaStore.setState({ conversations, conversationId: 'c1' });
    const { container } = render(<LunaHistorySheet />);
    expect(container.querySelector('[aria-current="true"]').textContent).toContain('Beta');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'amm' } });
    expect(container.querySelectorAll('.lunaSheet__item')).toHaveLength(1);
    expect(container.querySelector('mark').textContent).toBe('amm');
  });

  it('opens a match that is older than the loaded messages in place', () => {
    const jumpToMessage = vi.fn();
    useLunaStore.setState({
      jumpToMessage,
      searchQuery: 'x',
      messages: [{ id: 'new' }],
      searchResults: [
        { id: 'old', role: 'user', text: 'old x' },
        { id: 'new', role: 'assistant', text: 'new x' },
      ],
    });
    const { container } = render(<LunaSearchSheet />);
    const [first, second] = container.querySelectorAll('.lunaSheet__item');
    fireEvent.click(first);
    expect(jumpToMessage).toHaveBeenCalledWith('new');
    fireEvent.click(second);
    expect(jumpToMessage).toHaveBeenCalledTimes(1);
    expect(second.getAttribute('aria-expanded')).toBe('true');
  });
});
