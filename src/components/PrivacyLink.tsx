import { useTranslation } from 'react-i18next';
import { Linking, Pressable, Text } from 'react-native';

export function PrivacyLink() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage === 'en' ? 'en' : 'ar';
  const site = process.env.EXPO_PUBLIC_SITE_URL?.trim() || 'https://groo.groo.workers.dev';
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => void Linking.openURL(`${site.replace(/\/+$/, '')}/privacy#${lang}`)}
      className="min-h-12 justify-center self-center px-3"
    >
      <Text className="font-extrabold text-base text-green-dark underline">{t('app.privacy')}</Text>
    </Pressable>
  );
}
