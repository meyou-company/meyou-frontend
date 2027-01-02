import { useTranslation } from 'react-i18next';

/** Who sees what a VIP owner is publishing. «DEFAULT»: the owner's VIP settings decide, on the server. */
export default function AudiencePicker({ block, value, disabled, onChange }) {
  const { t } = useTranslation();
  return (
    <fieldset className={`${block}__visibility`} disabled={disabled}>
      <legend className={`${block}__visibilityLegend`}>{t('profile.photos.visibilityLabel')}</legend>
      {['DEFAULT', 'PUBLIC', 'VIP'].map((audience) => (
        <label key={audience} className={`${block}__visibilityOption`}>
          <input
            type="radio"
            name={`${block}-visibility`}
            value={audience}
            checked={value === audience}
            onChange={() => onChange?.(audience)}
          />
          <span dir="auto">{t(`vipContent.audience.${audience}`)}</span>
        </label>
      ))}
    </fieldset>
  );
}
