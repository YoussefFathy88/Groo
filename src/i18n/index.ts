import { getLocales } from 'expo-localization';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { I18nManager, Platform } from 'react-native';

import adminAr from './features/admin.ar.json';
import adminEn from './features/admin.en.json';
import ar from './ar.json';
import en from './en.json';
import googleAr from './features/google.ar.json';
import googleEn from './features/google.en.json';
import groupsAr from './features/groups.ar.json';
import groupsEn from './features/groups.en.json';
import habitAr from './features/habit.ar.json';
import habitEn from './features/habit.en.json';
import landingAr from './features/landing.ar.json';
import landingEn from './features/landing.en.json';
import oauthAr from './features/oauth.ar.json';
import oauthEn from './features/oauth.en.json';
import profileAr from './features/profile.ar.json';
import profileEn from './features/profile.en.json';
import progressAr from './features/progress.ar.json';
import progressEn from './features/progress.en.json';
import remindersAr from './features/reminders.ar.json';
import remindersEn from './features/reminders.en.json';
import tasksAr from './features/tasks.ar.json';
import tasksEn from './features/tasks.en.json';
import { isRTL, pickLanguage, type Language } from './language';
import { loadSavedLanguage, saveLanguage } from './languagePreference';
import { resolveLanguage } from '@/lib/profile';

export { formatNumber, type Language } from './language';

function phoneLanguage(): Language {
  // The static web export runs in Node, where there is no phone language yet.
  if (Platform.OS === 'web' && typeof window === 'undefined') return 'ar';
  // Web can read the saved choice at once (no flash); native loads it async below.
  if (Platform.OS === 'web') {
    try {
      return resolveLanguage(
        window.localStorage.getItem('groo.language'),
        getLocales()[0]?.languageCode,
      );
    } catch {
      // Storage blocked: use the phone language.
    }
  }
  return pickLanguage(getLocales()[0]?.languageCode);
}

/** Flip the layout. Web: instantly via <html dir>. Native: follows the phone (supportsRTL). */
export function applyDirection(language: Language) {
  const rtl = isRTL(language);
  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') {
      document.documentElement.dir = rtl ? 'rtl' : 'ltr';
      document.documentElement.lang = language;
    }
    return;
  }
  I18nManager.allowRTL(true);
  // Takes effect after the next app reload (native cannot flip live).
  I18nManager.forceRTL(rtl);
}

/** True when switching to this language needs an app reload to flip the layout (native only). */
export function needsReloadFor(language: Language): boolean {
  return Platform.OS !== 'web' && I18nManager.isRTL !== isRTL(language);
}

// Each feature keeps its own strings file (top-level keys must not clash with ar.json / en.json).
const arAll = { ...ar, ...adminAr, ...googleAr, ...groupsAr, ...habitAr, ...landingAr, ...oauthAr, ...profileAr, ...progressAr, ...remindersAr, ...tasksAr };
const enAll = { ...en, ...adminEn, ...googleEn, ...groupsEn, ...habitEn, ...landingEn, ...oauthEn, ...profileEn, ...progressEn, ...remindersEn, ...tasksEn };

const language = phoneLanguage();

const i18n = createInstance();

void i18n.use(initReactI18next).init({
  resources: { ar: { translation: arAll }, en: { translation: enAll } },
  lng: language,
  fallbackLng: 'ar',
  interpolation: { escapeValue: false }, // React already escapes.
});

applyDirection(language);

/** Switch language now and remember the choice (it beats the phone language from now on). */
export async function setAppLanguage(next: Language) {
  await i18n.changeLanguage(next);
  applyDirection(next);
  await saveLanguage(next);
}

// A saved choice from an earlier visit replaces the phone language once storage has loaded.
void loadSavedLanguage().then((saved) => {
  const wanted = resolveLanguage(saved, getLocales()[0]?.languageCode);
  if (saved && wanted !== i18n.language) {
    void i18n.changeLanguage(wanted);
    applyDirection(wanted);
  }
});

export default i18n;
