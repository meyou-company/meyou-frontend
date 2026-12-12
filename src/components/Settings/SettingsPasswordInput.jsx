import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './SettingsPasswordInput.scss';

/**
 * Password input for settings pages and dialogs with a show / hide toggle (same icons and texts as the sign-in
 * form). Hidden by default; the visibility lives in this component, so it is hidden again whenever the form that
 * renders it is closed and reopened. The toggle never clears the value and never submits the form.
 */
export default function SettingsPasswordInput({
  id: idProp,
  className = '',
  value,
  onChange,
  disabled = false,
  autoComplete = 'current-password',
  ...inputProps
}) {
  const { t } = useTranslation();
  const autoId = useId();
  const id = idProp ?? autoId;
  const [visible, setVisible] = useState(false);

  return (
    <div className="settings-password">
      <input
        {...inputProps}
        id={id}
        type={visible ? 'text' : 'password'}
        className={`${className} settings-password__input`.trim()}
        value={value}
        onChange={onChange}
        disabled={disabled}
        autoComplete={autoComplete}
      />
      <button
        type="button"
        className={`settings-password__toggle${visible ? ' is-visible' : ''}`}
        aria-label={visible ? t('auth.common.hidePassword') : t('auth.common.showPassword')}
        aria-pressed={visible}
        aria-controls={id}
        onClick={() => setVisible((v) => !v)}
        disabled={disabled}
      >
        <span className="settings-password__icon" aria-hidden="true" />
      </button>
    </div>
  );
}
