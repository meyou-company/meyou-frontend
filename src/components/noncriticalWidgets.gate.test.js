import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('non-critical global widgets — lazy gates', () => {
  it('lazy-loads Feedback modal only after feedback open', () => {
    const gate = readFileSync(
      join(process.cwd(), 'src/components/Feedback/FeedbackModalGate.jsx'),
      'utf8',
    );
    expect(gate).toContain('lazyWidget');
    expect(gate).toContain('WidgetChunkErrorBoundary');
    expect(gate).toContain('useFeedbackStore.subscribe');
    expect(gate).toMatch(/!loadChunk \|\| !isOpen/);
    const widget = readFileSync(
      join(process.cwd(), 'src/components/Feedback/FeedbackWidget.jsx'),
      'utf8',
    );
    expect(widget).toContain('fetchUnreadCount');
    expect(widget).not.toMatch(/from ['"]\.\/FeedbackModal['"]/);
  });

  it('lazy-loads Luna panel chunk while keeping FAB in the shell', () => {
    const shell = readFileSync(
      join(process.cwd(), 'src/components/Luna/LunaWidget.jsx'),
      'utf8',
    );
    expect(shell).toContain('lunaFab');
    expect(shell).toContain('LunaWidgetPanel');
    expect(shell).toContain('WidgetChunkErrorBoundary');
    expect(shell).not.toContain('EmojiPickerButton');
    const panel = readFileSync(
      join(process.cwd(), 'src/components/Luna/LunaWidgetPanel.jsx'),
      'utf8',
    );
    expect(panel).toContain('EmojiPickerButton');
  });

  it('lazy-loads BurgerMenu when the store opens', () => {
    const router = readFileSync(
      join(process.cwd(), 'src/router/AppRouter.jsx'),
      'utf8',
    );
    expect(router).toContain('WidgetChunkErrorBoundary');
    expect(router).toContain('useBurgerMenuStore.subscribe');
    expect(router).toContain('LanguageSettings');
  });
});