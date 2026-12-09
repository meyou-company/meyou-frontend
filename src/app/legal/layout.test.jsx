import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const lang = vi.hoisted(() => ({ value: 'en' }));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: lang.value } }) }));
vi.mock('../../i18n', () => ({ i18n: { t: (key) => key } }));
vi.mock('../../zustand/useAuthStore', () => ({
  useAuthStore: (selector) => selector({ isAuthed: false, user: null, clearSession: () => {} }),
}));

import LegalLayout from './layout';
import LegalDocumentView from './LegalDocumentView';
import { LEGAL_LOCALES } from '../../i18n/legal';

function renderDoc(language, documentKey = 'privacy') {
  lang.value = language;
  return render(
    <MemoryRouter initialEntries={['/legal/privacy']}>
      <LegalLayout>
        <LegalDocumentView documentKey={documentKey} />
      </LegalLayout>
    </MemoryRouter>,
  );
}

describe('legal pages — language and direction', () => {
  it('Arabic page is RTL and shows the Arabic document', () => {
    const { container } = renderDoc('ar');
    const root = container.querySelector('.legalLayout');
    expect(root.getAttribute('dir')).toBe('rtl');
    expect(root.getAttribute('lang')).toBe('ar');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(
      LEGAL_LOCALES.ar.LEGAL_DOCUMENTS.privacy.title,
    );
    expect(screen.getByRole('link', { name: 'سياسة الخصوصية' })).toBeTruthy();
  });

  it.each(['uk', 'en', 'ru', 'cs', 'es', 'fr', 'tr'])('%s page stays LTR with its own document', (code) => {
    const { container } = renderDoc(code, 'deleteAccount');
    expect(container.querySelector('.legalLayout').getAttribute('dir')).toBe('ltr');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(
      LEGAL_LOCALES[code].LEGAL_DOCUMENTS.deleteAccount.title,
    );
  });

  it.each(['privacy', 'terms', 'communityGuidelines', 'deleteAccount'])('renders %s in EN, RU and AR', (key) => {
    for (const code of ['en', 'ru', 'ar']) {
      const { unmount } = renderDoc(code, key);
      const doc = LEGAL_LOCALES[code].LEGAL_DOCUMENTS[key];
      expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(doc.title);
      expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(doc.sections.length);
      unmount();
    }
  });
});
