import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LegalLayout from '../layout';
import LegalDocumentView from '../LegalDocumentView';
import { getLegalUi } from '../../../i18n/legal';
import { useAuthStore } from '../../../zustand/useAuthStore';

/** Deletion itself happens in Settings → Security → Account management (identity confirmation, 30-day grace). */
const ACCOUNT_DELETION_SETTINGS_PATH = '/settings/security?manage=delete';

export default function LegalDeleteAccountPage() {
  const { i18n } = useTranslation();
  const ui = getLegalUi(i18n.language);
  const navigate = useNavigate();
  const isAuthed = useAuthStore((s) => s.isAuthed);

  return (
    <LegalLayout>
      <LegalDocumentView documentKey="deleteAccount" />
      {isAuthed ? (
        <div className="legalDeleteAction">
          <button
            type="button"
            className="legalDeleteAction__btn"
            onClick={() => navigate(ACCOUNT_DELETION_SETTINGS_PATH)}
          >
            {ui.deleteAccountAction}
          </button>
        </div>
      ) : null}
    </LegalLayout>
  );
}
