import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Header from '../../components/Navigation/Header';
import './MusicPage.scss';

export default function MusicPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <div className="musicPage">
      <Header alwaysVisible />
      <main className="musicPage__main">
        <h1 className="musicPage__title">{t('music.title')}</h1>
        <p className="musicPage__placeholder">{t('music.placeholder')}</p>
        <button type="button" className="musicPage__back" onClick={() => navigate(-1)}>
          {t('common.back')}
        </button>
      </main>
    </div>
  );
}