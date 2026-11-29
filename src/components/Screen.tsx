import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

/** Content width on desktop (the wrapper below). */
export const SCREEN_MAX_WIDTH = 960;
/** Wide desktop: Today's squad panel sits on the end side, from this screen width. */
export const SIDE_PANEL_MIN_SCREEN = 1280;
export const SIDE_PANEL_WIDTH = 300;
export const SIDE_PANEL_GAP = 24;
/** Width of a main column next to the squad panel (Today), reused by Tasks so both line up. */
export const MAIN_COLUMN_MAX_WIDTH = SCREEN_MAX_WIDTH - SIDE_PANEL_WIDTH - SIDE_PANEL_GAP;

/** Page wrapper: white background, safe areas, centered content up to desktop width. */
export function Screen({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-white">
      <ScrollView contentContainerClassName="grow items-center px-4 py-5">
        <View className="w-full gap-5" style={{ maxWidth: SCREEN_MAX_WIDTH }}>
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
