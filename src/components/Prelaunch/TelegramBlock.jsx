import { useTranslation } from 'react-i18next';
import { FaTelegramPlane } from 'react-icons/fa';

/** Community link from the server configuration; without it there is no block and no dead button. */
export default function TelegramBlock({ url, title, text }) {
  const { t } = useTranslation();
  if (!url) return null;
  return (
    <section className="prelaunchTelegram">
      {title ? <h2 className="prelaunchTelegram__title">{title}</h2> : null}
      <p>{text}</p>
      <a className="prelaunchTelegram__button" href={url} target="_blank" rel="noopener noreferrer">
        <FaTelegramPlane aria-hidden="true" />
        {t('prelaunch.telegram.button')}
      </a>
    </section>
  );
}
