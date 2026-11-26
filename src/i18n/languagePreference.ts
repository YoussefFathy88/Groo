import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const KEY = 'groo.language';
// The static web export runs in Node, where there is no browser storage.
const noStorage = Platform.OS === 'web' && typeof window === 'undefined';

/** The language the user picked in Me (overrides the phone language), or null. */
export async function loadSavedLanguage(): Promise<string | null> {
  if (noStorage) return null;
  try {
    return await AsyncStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export async function saveLanguage(language: string): Promise<void> {
  if (noStorage) return;
  try {
    await AsyncStorage.setItem(KEY, language);
  } catch {
    // Not saving is fine: the choice still works until the app closes.
  }
}
