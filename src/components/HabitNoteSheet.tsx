import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { cleanNote, NOTE_MAX, noteChanged, noteDirection } from '@/lib/notes';

type Props = {
  visible: boolean;
  /** The saved note (null = no note). */
  note: string | null;
  /** Save the cleaned note (null = delete it). Called only when it changed. */
  onSave: (note: string | null) => void;
  onClose: () => void;
};

/**
 * The habit's private note in a sheet (bottom sheet on phone, dialog on desktop). Closed until the
 * note button is tapped (Joee: keep the page calm). Saves by itself when the box loses focus and
 * when the sheet closes (Done, tap outside, back): no extra Save step.
 */
export function HabitNoteSheet({ visible, note, onSave, onClose }: Props) {
  const pending = useRef<string | null>(null);

  const commit = () => {
    const raw = pending.current;
    if (raw === null || !noteChanged(raw, note)) return;
    const check = cleanNote(raw);
    if (check.ok) onSave(check.note);
  };
  const close = () => {
    commit();
    pending.current = null;
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={close}>
      {visible && (
        <NoteBody
          initial={note}
          onInput={(raw) => {
            pending.current = raw;
          }}
          onCommit={commit}
          onDone={close}
        />
      )}
    </Sheet>
  );
}

function NoteBody({
  initial,
  onInput,
  onCommit,
  onDone,
}: {
  initial: string | null;
  onInput: (raw: string) => void;
  onCommit: () => void;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [draft, setDraft] = useState(initial ?? '');
  const [tooLong, setTooLong] = useState(false);

  return (
    <View className="w-full gap-3">
      <View className="flex-row items-center gap-2">
        <Icon name="notes" color="#157A42" size={24} strokeWidth={2.4} />
        <Text accessibilityRole="header" className="text-start font-extrabold text-xl text-ink">
          {t('habit.note.title')}
        </Text>
      </View>
      <Text className="text-start font-semibold text-sm text-muted">{t('habit.note.hint')}</Text>
      <TextInput
        accessibilityLabel={t('habit.note.title')}
        value={draft}
        onChangeText={(raw) => {
          setDraft(raw);
          onInput(raw);
        }}
        onBlur={() => {
          setTooLong(!cleanNote(draft).ok);
          onCommit();
        }}
        autoFocus={!initial}
        placeholder={t('habit.note.placeholder')}
        placeholderTextColor="#9AA39E"
        multiline
        maxLength={NOTE_MAX}
        textAlignVertical="top"
        style={{ writingDirection: noteDirection(i18n.language) }}
        className="max-h-[320px] min-h-[160px] rounded-2xl border-2 border-line bg-white px-3.5 py-3 text-start font-semibold text-base text-ink focus:border-green"
      />
      {tooLong && (
        <Text
          accessibilityLiveRegion="polite"
          className="text-start font-bold text-sm text-[#7A5A12]"
        >
          {t('habit.note.tooLong')}
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        onPress={onDone}
        className="min-h-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-green-dark bg-green active:translate-y-0.5"
      >
        <Text className="font-extrabold text-base text-white">{t('habit.note.close')}</Text>
      </Pressable>
    </View>
  );
}
