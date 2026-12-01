import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { GROUP_NAME_MAX } from '@/lib/groupName';
import { groupErrorKey, normalizeInviteCode } from '@/lib/groupView';
import { useCreateGroup, useJoinGroup } from '@/lib/useGroups';

import { Btn, Note, Sheet, SheetHeader } from './parts';

export type CreateJoinMode = 'create' | 'join';


type Props = {
  mode: CreateJoinMode | null;
  onClose: () => void;
  /** Called with the group id after creating or joining. */
  onDone: (groupId: string) => void;
};

/** Create a group (1 input: name) or join one by code. */
export function CreateJoinSheet({ mode, onClose, onDone }: Props) {
  return (
    <Sheet visible={mode !== null} onClose={onClose}>
      {mode === 'create' && <CreateForm onClose={onClose} onDone={onDone} />}
      {mode === 'join' && <JoinForm onClose={onClose} onDone={onDone} />}
    </Sheet>
  );
}

const INPUT =
  'min-h-[54px] rounded-2xl border-2 border-line bg-white px-3.5 text-start font-semibold text-[17px] text-ink focus:border-green';

function CreateForm({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const { t } = useTranslation();
  const create = useCreateGroup();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const clean = name.replace(/\s+/g, ' ').trim();
  const ok = clean.length > 0 && [...clean].length <= GROUP_NAME_MAX;

  const submit = () => {
    if (!ok || create.isPending) return;
    setError(null);
    create.mutate(clean, {
      onSuccess: (g) => onDone(g.id),
      onError: (e) => setError(t(groupErrorKey(e))),
    });
  };

  return (
    <>
      <SheetHeader title={t('groups.create.title')} onClose={onClose} />
      <View className="gap-2">
        <Text
          nativeID="group-name-label"
          className="text-start font-extrabold text-[15px] text-ink"
        >
          {t('groups.create.nameLabel')}
        </Text>
        <TextInput
          accessibilityLabelledBy="group-name-label"
          aria-labelledby="group-name-label"
          autoFocus
          value={name}
          onChangeText={setName}
          maxLength={GROUP_NAME_MAX}
          placeholder={t('groups.create.namePlaceholder')}
          placeholderTextColor="#9AA39E"
          returnKeyType="done"
          onSubmitEditing={submit}
          className={INPUT}
        />
      </View>
      <Note text={error} />
      <Btn
        label={create.isPending ? t('groups.create.busy') : t('groups.create.submit')}
        onPress={submit}
        disabled={!ok}
        busy={create.isPending}
      />
    </>
  );
}

function JoinForm({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const { t } = useTranslation();
  const join = useJoinGroup();
  const [raw, setRaw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const code = normalizeInviteCode(raw);
  // Only complain once something code-sized was typed.
  const showInvalid = !code && raw.replace(/[^A-Za-z0-9]/g, '').length >= 8;

  const submit = () => {
    if (!code || join.isPending) return;
    setError(null);
    join.mutate(code, {
      onSuccess: onDone,
      onError: (e) => setError(t(groupErrorKey(e))),
    });
  };

  return (
    <>
      <SheetHeader title={t('groups.join.title')} onClose={onClose} />
      <View className="gap-2">
        <Text nativeID="join-code-label" className="text-start font-extrabold text-[15px] text-ink">
          {t('groups.join.codeLabel')}
        </Text>
        <TextInput
          accessibilityLabelledBy="join-code-label"
          aria-labelledby="join-code-label"
          autoFocus
          autoCapitalize="characters"
          autoCorrect={false}
          value={raw}
          onChangeText={setRaw}
          maxLength={120}
          placeholder={t('groups.join.codePlaceholder')}
          placeholderTextColor="#9AA39E"
          returnKeyType="go"
          onSubmitEditing={submit}
          className={`${INPUT} text-center tracking-widest`}
          style={{ writingDirection: 'ltr' }}
        />
        <Text className="text-start font-semibold text-sm text-muted">
          {showInvalid ? t('groups.join.invalid') : t('groups.join.hint')}
        </Text>
      </View>
      <Note text={error} />
      <Btn
        label={join.isPending ? t('groups.join.busy') : t('groups.join.submit')}
        onPress={submit}
        disabled={!code}
        busy={join.isPending}
      />
    </>
  );
}
