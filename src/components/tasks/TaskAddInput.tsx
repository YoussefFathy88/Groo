import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { cleanTitle, TITLE_MAX } from '@/lib/tasks';

type Props = {
  placeholder: string;
  /** Gets the cleaned title. Called on Enter. */
  onAdd: (title: string) => void;
  /** Optional small control on the end side (the day chip on the Tasks tab). */
  end?: ReactNode;
};

/** One text box: type, press Enter, done. Empty input does nothing; the box stays focused. */
export function TaskAddInput({ placeholder, onAdd, end }: Props) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [tooLong, setTooLong] = useState(false);

  const submit = () => {
    const check = cleanTitle(text);
    if (!check.ok) {
      setTooLong(check.reason === 'tooLong');
      return;
    }
    setTooLong(false);
    setText('');
    onAdd(check.title);
  };

  return (
    <View className="gap-1">
      <View className="flex-row items-center gap-2">
        <TextInput
          accessibilityLabel={t('tasks.addLabel')}
          value={text}
          onChangeText={setText}
          maxLength={TITLE_MAX + 20}
          placeholder={placeholder}
          placeholderTextColor="#9AA39E"
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={submit}
          className="min-h-[52px] min-w-0 flex-1 rounded-2xl border-2 border-dashed border-line bg-white px-3.5 text-start font-semibold text-base text-ink focus:border-solid focus:border-green"
        />
        {end}
      </View>
      {tooLong && (
        <Text
          accessibilityLiveRegion="polite"
          className="text-start font-bold text-sm text-[#7A5A12]"
        >
          {t('tasks.tooLong')}
        </Text>
      )}
    </View>
  );
}
