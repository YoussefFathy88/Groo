import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { cleanGroupName, GROUP_NAME_MAX } from '@/lib/groupName';
import { groupErrorKey } from '@/lib/groupView';
import { type Group, useRenameGroup } from '@/lib/useGroups';

import { Btn, Note, Sheet, SheetHeader } from './parts';

type Props = { group: Group | null; onClose: () => void };

/** Owner-only: change the group's name (name prefilled, Save / Cancel). */
export function RenameGroupSheet({ group, onClose }: Props) {
  return (
    <Sheet visible={group !== null} onClose={onClose}>
      {group && <RenameForm group={group} onClose={onClose} />}
    </Sheet>
  );
}

function RenameForm({ group, onClose }: { group: Group; onClose: () => void }) {
  const { t } = useTranslation();
  const rename = useRenameGroup();
  const [name, setName] = useState(group.name);
  const [error, setError] = useState<string | null>(null);
  const clean = cleanGroupName(name);
  const tooLong = [...name.replace(/\s+/g, ' ').trim()].length > GROUP_NAME_MAX;
  const ok = clean !== null && clean !== group.name;

  const submit = () => {
    if (!clean || !ok || rename.isPending) return;
    setError(null);
    rename.mutate(
      { groupId: group.id, name: clean },
      { onSuccess: onClose, onError: (e) => setError(t(groupErrorKey(e))) },
    );
  };

  return (
    <>
      <SheetHeader title={t('groups.rename.title')} onClose={onClose} />
      <View className="gap-2">
        <Text nativeID="rename-name-label" className="text-start font-extrabold text-[15px] text-ink">
          {t('groups.create.nameLabel')}
        </Text>
        <TextInput
          accessibilityLabelledBy="rename-name-label"
          aria-labelledby="rename-name-label"
          autoFocus
          value={name}
          onChangeText={(v) => {
            setName(v);
            setError(null);
          }}
          maxLength={GROUP_NAME_MAX + 10}
          placeholder={t('groups.create.namePlaceholder')}
          placeholderTextColor="#9AA39E"
          returnKeyType="done"
          onSubmitEditing={submit}
          className="min-h-[54px] rounded-2xl border-2 border-line bg-white px-3.5 text-start font-semibold text-[17px] text-ink focus:border-green"
        />
        {tooLong && (
          <Text accessibilityLiveRegion="polite" className="text-start font-bold text-sm text-[#7A5A12]">
            {t('groups.rename.tooLong')}
          </Text>
        )}
      </View>
      <Note text={error} />
      <View className="flex-row gap-2">
        <Btn kind="secondary" grow label={t('groups.rename.cancel')} onPress={onClose} />
        <Btn
          grow
          label={rename.isPending ? t('groups.rename.busy') : t('groups.rename.save')}
          onPress={submit}
          disabled={!ok}
          busy={rename.isPending}
        />
      </View>
    </>
  );
}
