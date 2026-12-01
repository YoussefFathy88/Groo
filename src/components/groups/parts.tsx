import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, Text, useWindowDimensions, View } from 'react-native';

import { Avatar as UserAvatar } from '../Avatar';
import { Icon } from '../Icon';
import type { IconName } from '../icons';
import { SHEET_FULL_SCREEN } from '@/components/Sheet';

export const DESKTOP_MIN_WIDTH = 768;

/** A member's avatar (shared Avatar: picked picture, else initial). `ring` = white border for stacks. */
export function Avatar({
  avatarKey,
  name,
  size = 42,
  ring = false,
}: {
  avatarKey?: string;
  name: string;
  size?: number;
  ring?: boolean;
}) {
  return (
    <View
      aria-hidden
      className="rounded-full"
      style={ring ? { borderWidth: 3, borderColor: '#FFFFFF' } : undefined}
    >
      <UserAvatar avatarKey={avatarKey} name={name} size={size} />
    </View>
  );
}

type BtnProps = {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'amber' | 'quiet' | 'tint' | 'danger';
  icon?: IconName;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
  grow?: boolean;
};

const KIND = {
  primary: { box: 'border-green-dark bg-green', text: 'text-white', icon: '#FFFFFF' },
  secondary: { box: 'border-line bg-white', text: 'text-green-dark', icon: '#157A42' },
  amber: { box: 'border-amber-dark bg-amber', text: 'text-amber-ink', icon: '#2A1A00' },
  quiet: { box: 'border-line bg-[#F2F4F2]', text: 'text-muted', icon: '#6B7570' },
  // Soft green (secondary action that must not look disabled) and soft red outline (leave / delete).
  tint: { box: 'border-green-line bg-green-tint', text: 'text-green-dark', icon: '#157A42' },
  danger: { box: 'border-red-line bg-white', text: 'text-red', icon: '#C0392B' },
} as const;

/** Chunky button (3D bottom edge), min 48px high. */
export function Btn({
  label,
  onPress,
  kind = 'primary',
  icon,
  disabled,
  busy,
  accessibilityLabel,
  grow,
}: BtnProps) {
  const k = KIND[kind];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      className={`min-h-12 flex-row items-center justify-center gap-2 rounded-2xl border-2 ${kind === 'quiet' ? '' : 'border-b-[5px]'} px-4 active:translate-y-0.5 ${k.box} ${grow ? 'flex-1' : ''} ${disabled ? 'opacity-50' : ''}`}
    >
      {icon && <Icon name={icon} color={k.icon} size={20} strokeWidth={2.6} />}
      <Text className={`font-extrabold text-base ${k.text}`}>{label}</Text>
    </Pressable>
  );
}

/** Bottom sheet on phone, centered dialog on desktop (same pattern as FixCountSheet). */
export function Sheet({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const wide = useWindowDimensions().width >= DESKTOP_MIN_WIDTH;
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={SHEET_FULL_SCREEN}
        className={`flex-1 bg-[rgba(20,30,24,0.45)] ${wide ? 'items-center justify-center p-6' : 'justify-end'}`}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('groups.close')}
          onPress={onClose}
          className="absolute inset-0"
        />
        <View
          accessibilityViewIsModal
          className={`max-h-full gap-4 bg-white px-5 pb-7 pt-4 ${wide ? 'w-full max-w-[440px] rounded-[28px]' : 'rounded-t-[28px]'}`}
        >
          {!wide && <View className="h-1.5 w-11 self-center rounded-full bg-line" />}
          {children}
        </View>
      </View>
    </Modal>
  );
}

export function SheetHeader({ title, onClose }: { title: string; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center gap-2">
      <Text
        accessibilityRole="header"
        className="flex-1 text-start font-extrabold text-2xl text-ink"
      >
        {title}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('groups.close')}
        onPress={onClose}
        className="h-12 w-12 items-center justify-center rounded-full active:bg-line"
      >
        <Icon name="close" color="#1F2A24" size={24} strokeWidth={2.6} />
      </Pressable>
    </View>
  );
}

/** Gentle amber note for errors (never red). */
export function Note({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      className="rounded-2xl border-2 border-banner-line bg-banner px-3.5 py-3"
    >
      <Text className="text-start font-bold text-base text-[#7A5A12]">{text}</Text>
    </View>
  );
}

/** A row with a checkbox (≥48px), for picking groups or habits. */
export function CheckRow({
  label,
  checked,
  onToggle,
  leading,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
  leading?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onToggle}
      className={`min-h-14 flex-row items-center gap-3 rounded-2xl border-2 px-3.5 py-2 ${checked ? 'border-green-line bg-green-tint' : 'border-line bg-white'}`}
    >
      {leading}
      <Text numberOfLines={1} className="flex-1 text-start font-extrabold text-base text-ink">
        {label}
      </Text>
      <View
        className={`h-7 w-7 items-center justify-center rounded-lg border-2 ${checked ? 'border-green-dark bg-green' : 'border-line bg-white'}`}
      >
        {checked && <Icon name="check" color="#FFFFFF" size={16} strokeWidth={3.2} />}
      </View>
    </Pressable>
  );
}
