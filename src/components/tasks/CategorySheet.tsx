import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import {
  CATEGORY_COLORS,
  CATEGORY_MAX,
  CATEGORY_NAME_MAX,
  CATEGORY_PALETTE,
  type CategoryColor,
  type CategoryLabelKey,
  categoryName,
  cleanCategoryName,
  nextColor,
  reservedNames,
  type TaskCategory,
} from '@/lib/taskCategories';
import { showTaskToast } from '@/lib/taskToast';
import { categoryErrorKey, useTaskCategoryMutation } from '@/lib/useTaskCategories';

export type CategorySheetMode = { kind: 'new' } | { kind: 'edit'; category: TaskCategory } | null;

type Props = {
  mode: CategorySheetMode;
  categories: readonly TaskCategory[];
  onClose: () => void;
  /** New category saved (optimistic): its id, so the add box can pick it at once. */
  onCreated?: (id: string) => void;
};

/**
 * Small sheet for a task category (1A): "+ New" (name + 1 of 6 colors) from the add box, or
 * rename / recolor / delete from a long-pressed section header on the Tasks tab.
 */
export function CategorySheet({ mode, categories, onClose, onCreated }: Props) {
  return (
    <Sheet visible={mode !== null} onClose={onClose}>
      {mode && (
        <CategoryForm
          key={mode.kind === 'edit' ? mode.category.id : 'new'}
          mode={mode}
          categories={categories}
          onClose={onClose}
          onCreated={onCreated}
        />
      )}
    </Sheet>
  );
}

type FormProps = Omit<Props, 'mode'> & { mode: NonNullable<CategorySheetMode> };

function CategoryForm({ mode, categories, onClose, onCreated }: FormProps) {
  const { t, i18n } = useTranslation();
  const editing = mode.kind === 'edit' ? mode.category : null;
  const shown = (c: TaskCategory) => categoryName(c, (k) => t(`tasks.categories.${k}`));
  const [name, setName] = useState(editing ? shown(editing) : '');
  const [color, setColor] = useState<CategoryColor>(editing?.color ?? nextColor(categories));
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  // The sheet closes at once (optimistic); a failed save rolls back and says so in the task
  // line, which lives outside the sheet.
  const save = useTaskCategoryMutation({
    onError: (e) => showTaskToast(t(`tasks.categories.${categoryErrorKey(e)}`), 'error'),
  });
  const full = !editing && categories.length >= CATEGORY_MAX;

  const submit = () => {
    if (full) return setProblem(t('tasks.categories.tooMany'));
    // Never the default names or "Other", in any app language (the DB refuses some of them too).
    const reserved = reservedNames(
      (['en', 'ar'] as const).map((lng) => {
        const tr = i18n.getFixedT(lng);
        return (k: CategoryLabelKey) => tr(`tasks.categories.${k}`);
      }),
      editing?.key ?? null,
    );
    const others = [...categories.filter((c) => c.id !== editing?.id).map(shown), ...reserved];
    const check = cleanCategoryName(name, others);
    if (!check.ok) return setProblem(t(`tasks.categories.${check.reason}`));
    if (editing) {
      const patch: { name?: string | null; color?: CategoryColor } = {};
      // A default keeps showing its translation while the name is unchanged.
      if (check.name !== shown(editing)) patch.name = check.name;
      if (color !== editing.color) patch.color = color;
      if (Object.keys(patch).length > 0) save.edit(editing.id, patch);
    } else {
      const id = save.add(check.name, color);
      onCreated?.(id);
    }
    onClose();
  };

  return (
    <View className="w-full gap-4">
      <Text accessibilityRole="header" className="text-start font-extrabold text-xl text-ink">
        {t(editing ? 'tasks.categories.editTitle' : 'tasks.categories.newTitle')}
      </Text>

      <View className="gap-1">
        <Text className="text-start font-extrabold text-[15px] text-ink">
          {t('tasks.categories.name')}
        </Text>
        <TextInput
          accessibilityLabel={t('tasks.categories.name')}
          value={name}
          onChangeText={(v) => {
            setName(v);
            setProblem(null);
          }}
          autoFocus={!editing}
          maxLength={CATEGORY_NAME_MAX + 10}
          placeholder={t('tasks.categories.namePlaceholder')}
          placeholderTextColor="#9AA39E"
          returnKeyType="done"
          onSubmitEditing={submit}
          className="min-h-[52px] rounded-2xl border-2 border-line bg-white px-3.5 text-start font-semibold text-base text-ink focus:border-green"
        />
      </View>

      <View className="gap-2">
        <Text className="text-start font-extrabold text-[15px] text-ink">
          {t('tasks.categories.color')}
        </Text>
        <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
          {CATEGORY_COLORS.map((c) => {
            const on = c === color;
            return (
              <Pressable
                key={c}
                accessibilityRole="radio"
                role="radio"
                aria-checked={on}
                accessibilityState={{ selected: on }}
                accessibilityLabel={t(`tasks.categories.colorNames.${c}`)}
                onPress={() => setColor(c)}
                className={`h-12 w-12 items-center justify-center rounded-full border-[3px] ${on ? 'border-ink' : 'border-transparent'}`}
              >
                <View
                  className="h-9 w-9 items-center justify-center rounded-full"
                  style={{ backgroundColor: CATEGORY_PALETTE[c].dot }}
                >
                  {on && <Icon name="check" color="#FFFFFF" size={18} strokeWidth={3.5} />}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {problem && (
        <Text
          accessibilityLiveRegion="polite"
          className="text-start font-bold text-sm text-[#7A5A12]"
        >
          {problem}
        </Text>
      )}

      {confirming && editing ? (
        <View
          accessibilityLiveRegion="polite"
          className="gap-3 rounded-2xl border-2 border-banner-line bg-banner p-4"
        >
          <Text className="text-start font-extrabold text-base text-[#7A5A12]">
            {t('tasks.categories.deleteAsk')}
          </Text>
          <View className="flex-row gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={() => setConfirming(false)}
              className="min-h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-2xl border-2 border-b-[5px] border-green-dark bg-green active:translate-y-0.5"
            >
              <Text className="font-extrabold text-base text-white">
                {t('tasks.categories.deleteNo')}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                save.remove(editing.id);
                onClose();
              }}
              className="min-h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-2xl border-2 border-b-[5px] border-red-line bg-white active:translate-y-0.5"
            >
              <Text className="font-extrabold text-base text-red-dark">
                {t('tasks.categories.deleteYes')}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View className="gap-2">
          <View className="flex-row gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              className="min-h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5"
            >
              <Text className="font-extrabold text-base text-ink">
                {t('tasks.categories.cancel')}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={submit}
              className="min-h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-2xl border-2 border-b-[5px] border-green-dark bg-green active:translate-y-0.5"
            >
              <Text className="font-extrabold text-base text-white">
                {t(editing ? 'tasks.categories.save' : 'tasks.categories.create')}
              </Text>
            </Pressable>
          </View>
          {editing && (
            <Pressable
              accessibilityRole="button"
              onPress={() => setConfirming(true)}
              className="min-h-12 items-center justify-center rounded-2xl px-4 active:bg-red-tint"
            >
              <Text className="font-extrabold text-base text-red-dark">
                {t('tasks.categories.delete')}
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}
