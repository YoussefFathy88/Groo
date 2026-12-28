import { useTranslation } from 'react-i18next';

export function PrivacyLink() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage === 'en' ? 'en' : 'ar';
  return (
    <a
      href={`/privacy#${lang}`}
      className="mx-auto flex min-h-12 items-center px-3 font-extrabold text-base text-green-dark underline"
    >
      {t('app.privacy')}
    </a>
  );
}
