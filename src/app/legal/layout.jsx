import { i18n as translation } from "../../i18n";
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getLegalNav, getLegalUi } from '../../i18n/legal';
import { getLocaleDirection, normalizeLocale } from '../../i18n/config';
import { useAuthStore } from '../../zustand/useAuthStore';
import { hasAcceptedTerms } from '../../utils/authTerms';
import './legal.scss';

export default function LegalLayout({ children }) {
  const { i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const isAuthed = useAuthStore((s) => s.isAuthed);
  const user = useAuthStore((s) => s.user);
  const clearSession = useAuthStore((s) => s.clearSession);
  const nav = getLegalNav(i18n.language);
  const ui = getLegalUi(i18n.language);

  const goHome = () => {
    if (isAuthed && user) {
      if (!hasAcceptedTerms(user)) {
        clearSession();
        navigate('/auth/login', { replace: true });
        return;
      }
      navigate('/profile');
      return;
    }
    navigate('/');
  };

  // Arabic pages are RTL (text aligned to the right, page mirrored); the rest of the app keeps its own RTL rules.
  const locale = normalizeLocale(i18n.language);

  return (
    <div className="legalLayout" dir={getLocaleDirection(locale)} lang={locale}>
      <div className="legalLayout__inner">
        <header className="legalLayout__header">
          <h1 className="legalLayout__brand">{ui.brand}</h1>
          <div className="legalLayout__headerActions">
            <button
              type="button"
              className="legalLayout__homeLink"
              onClick={goHome}
            >
              {ui.backHome}
            </button>
          </div>
        </header>

        <nav className="legalLayout__nav" aria-label={translation.t("uiText.legal_documents")}>
          {nav.map((item) => {
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.key}
                to={item.path}
                className={`legalLayout__navLink${isActive ? ' legalLayout__navLink--active' : ''}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <main className="legalLayout__main">{children}</main>
      </div>
    </div>
  );
}
