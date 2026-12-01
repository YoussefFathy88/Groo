import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { isRTL, type Language } from '@/i18n/language';
import { addDays, type LocalDate } from '@/lib/dates';
import { formatDay } from '@/lib/logging';
import { cleanNote, NOTE_MAX, noteChanged, noteDirection } from '@/lib/notes';
import { CATEGORY_PALETTE, categoryName, sortCategories } from '@/lib/taskCategories';
import { cleanTitle, TITLE_MAX, type Task } from '@/lib/tasks';
import { useTaskCategories } from '@/lib/useTaskCategories';

import { CategorySheet, type CategorySheetMode } from './CategorySheet';
import { type ReminderPatch, TaskReminderRow } from './TaskReminderRow';

type Props = {
  task: Task | null;
  today: LocalDate;
  onRename: (title: string) => void;
  onSetDay: (day: LocalDate | null) => void;
  /** Save the task's note (null = no note). Takes the id so a late save never hits another task. */
  onSetNote: (id: string, note: string | null) => void;
  /** Save the reminder time (and a picked day). Takes the id, like the note. */
  onSetReminder: (id: string, patch: ReminderPatch) => void;
  /** Put the task in a category, or Other (null). Takes the id, like the note. */
  onSetCategory: (id: string, categoryId: string | null) => void;
  onDelete: () => void;
  onClose: () => void;
};

type BodyProps = Omit<Props, 'onSetNote'> & {
  task: Task;
  onNoteInput: (raw: string) => void;
  onNoteCommit: () => void;
};

const chip = 'min-h-12 justify-center rounded-[14px] border-2 px-3.5';

/**
 * Long-press / "⋯" sheet for a task: rename, set / clear the day, a reminder time, a private note, delete
 * (one-line confirm). The note saves by itself when its box loses focus and when the sheet
 * closes (Close button, tap outside, back), so there is no extra Save step.
 */
export function TaskSheet({ task, onClose, onSetNote, ...rest }: Props) {
  // The note as typed, with the task it belongs to (only ever saved for that same task).
  const pending = useRef<{ id: string; raw: string } | null>(null);

  const commitNote = () => {
    const p = pending.current;
    if (!task || !p || p.id !== task.id || !noteChanged(p.raw, task.note)) return;
    const check = cleanNote(p.raw);
    if (check.ok) onSetNote(task.id, check.note);
  };
  const close = () => {
    commitNote();
    pending.current = null;
    onClose();
  };

  return (
    <Sheet visible={task !== null} onClose={close}>
      {/* Keyed by id: the name box, note and the confirm reset when another task opens. */}
      {task && (
        <TaskSheetBody
          key={task.id}
          task={task}
          onClose={close}
          onNoteInput={(raw) => {
            pending.current = { id: task.id, raw };
          }}
          onNoteCommit={commitNote}
          {...rest}
        />
      )}
    </Sheet>
  );
}

function TaskSheetBody({
  task,
  today,
  onRename,
  onSetDay,
  onSetReminder,
  onSetCategory,
  onDelete,
  onClose,
  onNoteInput,
  onNoteCommit,
}: BodyProps) {
  const { t, i18n } = useTranslation();
  const categories = useTaskCategories();
  const categoryList = sortCategories(categories.data ?? [], []);
  // Long-press a category: rename / recolor / delete it (also the ones with no tasks).
  const [categoryEdit, setCategoryEdit] = useState<CategorySheetMode>(null);
  const lang = (i18n.language === 'en' ? 'en' : 'ar') as Language;
  const flip = isRTL(lang) ? { transform: [{ scaleX: -1 }] } : undefined;
  const [draft, setDraft] = useState(task.title);
  const [tooLong, setTooLong] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState(task.note ?? '');

  const day = task.due_date;
  const tomorrow = addDays(today, 1);

  const saveName = () => {
    const check = cleanTitle(draft);
    if (!check.ok) {
      setTooLong(check.reason === 'tooLong');
      if (check.reason === 'empty') setDraft(task.title);
      return;
    }
    setTooLong(false);
    if (check.title !== task.title) onRename(check.title);
  };

  const dayChip = (label: string, value: LocalDate | null) => {
    const on = day === value;
    return (
      <Pressable
        key={label}
        accessibilityRole="radio"
        role="radio"
        aria-checked={on}
        accessibilityState={{ selected: on }}
        onPress={() => onSetDay(value)}
        className={`${chip} ${on ? 'border-green-line bg-green-tint' : 'border-line bg-white'}`}
      >
        <Text className={`font-extrabold text-base ${on ? 'text-green-dark' : 'text-ink'}`}>
          {label}
        </Text>
      </Pressable>
    );
  };

  // The stepper picks any other day (never before today).
  const base = day ?? today;
  const canEarlier = day !== null && day > today;

  return (
    <View className="w-full gap-4">
      <Text accessibilityRole="header" className="text-start font-extrabold text-xl text-ink">
        {t('tasks.sheet.title')}
      </Text>

      <View className="gap-1">
        <View className="flex-row items-center gap-2">
          <TextInput
            accessibilityLabel={t('tasks.sheet.name')}
            value={draft}
            onChangeText={setDraft}
            maxLength={TITLE_MAX + 20}
            returnKeyType="done"
            onSubmitEditing={saveName}
            className="min-h-[52px] min-w-0 flex-1 rounded-2xl border-2 border-line bg-white px-3.5 text-start font-semibold text-base text-ink focus:border-green"
          />
          <Pressable
            accessibilityRole="button"
            onPress={saveName}
            className="min-h-[52px] justify-center rounded-2xl border-2 border-b-[5px] border-green-dark bg-green px-4 active:translate-y-0.5"
          >
            <Text className="font-extrabold text-base text-white">{t('tasks.sheet.save')}</Text>
          </Pressable>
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

      <View className="gap-1">
        <Text className="text-start font-extrabold text-[15px] text-ink">
          {t('tasks.sheet.note')}
        </Text>
        <TextInput
          accessibilityLabel={t('tasks.sheet.note')}
          value={note}
          onChangeText={(raw) => {
            setNote(raw);
            onNoteInput(raw);
          }}
          onBlur={() => {
            onNoteCommit();
          }}
          placeholder={t('tasks.sheet.notePlaceholder')}
          placeholderTextColor="#9AA39E"
          multiline
          maxLength={NOTE_MAX}
          textAlignVertical="top"
          style={{ writingDirection: noteDirection(lang) }}
          className="max-h-[200px] min-h-[96px] rounded-2xl border-2 border-line bg-white px-3.5 py-3 text-start font-semibold text-base text-ink focus:border-green"
        />
      </View>

      <View className="gap-2">
        <Text className="text-start font-extrabold text-[15px] text-ink">
          {t('tasks.categories.sheetRow')}
        </Text>
        <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
          {categoryList.map((c) => {
            const on = task.category_id === c.id;
            const p = CATEGORY_PALETTE[c.color];
            return (
              <Pressable
                key={c.id}
                accessibilityRole="radio"
                role="radio"
                aria-checked={on}
                accessibilityState={{ selected: on }}
                accessibilityLabel={t('tasks.categories.radioLabel', {
                  name: categoryName(c, (k) => t(`tasks.categories.${k}`)),
                })}
                accessibilityHint={t('tasks.categories.headerHint')}
                onPress={() => onSetCategory(task.id, c.id)}
                onLongPress={() => setCategoryEdit({ kind: 'edit', category: c })}
                delayLongPress={450}
                className={`${chip} flex-row items-center gap-1.5`}
                style={
                  on
                    ? { backgroundColor: p.tint, borderColor: p.dot }
                    : { backgroundColor: '#FFFFFF', borderColor: '#E5E5E5' }
                }
              >
                <View className="h-3 w-3 rounded-full" style={{ backgroundColor: p.dot }} />
                <Text
                  className="font-extrabold text-base"
                  style={{ color: on ? p.ink : '#1F2A24' }}
                >
                  {categoryName(c, (k) => t(`tasks.categories.${k}`))}
                </Text>
              </Pressable>
            );
          })}
          {(() => {
            const on =
              task.category_id === null || !categoryList.some((c) => c.id === task.category_id);
            return (
              <Pressable
                accessibilityRole="radio"
                role="radio"
                aria-checked={on}
                accessibilityState={{ selected: on }}
                accessibilityLabel={t('tasks.categories.radioLabel', {
                  name: t('tasks.categories.none'),
                })}
                onPress={() => onSetCategory(task.id, null)}
                className={`${chip} ${on ? 'border-green-line bg-green-tint' : 'border-line bg-white'}`}
              >
                <Text className={`font-extrabold text-base ${on ? 'text-green-dark' : 'text-ink'}`}>
                  {t('tasks.categories.none')}
                </Text>
              </Pressable>
            );
          })()}
        </View>
      </View>

      <View className="gap-2">
        <Text className="text-start font-extrabold text-[15px] text-ink">
          {t('tasks.sheet.day')}
        </Text>
        <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
          {dayChip(t('tasks.sheet.today'), today)}
          {dayChip(t('tasks.sheet.tomorrow'), tomorrow)}
          {dayChip(t('tasks.sheet.noDay'), null)}
        </View>
        <View className="flex-row items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('tasks.sheet.prevDay')}
            accessibilityState={{ disabled: !canEarlier }}
            disabled={!canEarlier}
            onPress={() => onSetDay(addDays(base, -1))}
            className={`h-12 w-12 items-center justify-center rounded-2xl border-2 border-line bg-white ${canEarlier ? '' : 'opacity-35'}`}
          >
            <View style={flip}>
              <Icon name="back" color="#1F2A24" size={22} strokeWidth={2.6} />
            </View>
          </Pressable>
          <Text
            accessibilityLiveRegion="polite"
            className="min-w-0 flex-1 text-center font-bold text-base text-ink"
          >
            {day ? formatDay(day, lang) : t('tasks.sheet.noDay')}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('tasks.sheet.nextDay')}
            onPress={() => onSetDay(day ? addDays(day, 1) : tomorrow)}
            className="h-12 w-12 items-center justify-center rounded-2xl border-2 border-line bg-white"
          >
            <View style={flip}>
              <Icon name="forward" color="#1F2A24" size={22} strokeWidth={2.6} />
            </View>
          </Pressable>
        </View>
      </View>

      <TaskReminderRow task={task} today={today} onSet={onSetReminder} />
      <CategorySheet
        mode={categoryEdit}
        categories={categories.data ?? []}
        onClose={() => setCategoryEdit(null)}
      />

      {confirming ? (
        <View
          accessibilityLiveRegion="polite"
          className="gap-3 rounded-2xl border-2 border-banner-line bg-banner p-4"
        >
          <Text className="text-start font-extrabold text-base text-[#7A5A12]">
            {t('tasks.sheet.deleteAsk')}
          </Text>
          <View className="flex-row gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={() => setConfirming(false)}
              className="min-h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-2xl border-2 border-b-[5px] border-green-dark bg-green active:translate-y-0.5"
            >
              <Text className="font-extrabold text-base text-white">
                {t('tasks.sheet.deleteNo')}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onDelete}
              className="min-h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-2xl border-2 border-b-[5px] border-[#E8C77A] bg-white active:translate-y-0.5"
            >
              <Text className="font-extrabold text-base text-[#7A5A12]">
                {t('tasks.sheet.deleteYes')}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View className="flex-row gap-2">
          <Pressable
            accessibilityRole="button"
            onPress={() => setConfirming(true)}
            className="min-h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5"
          >
            <Text className="font-extrabold text-base text-[#7A5A12]">
              {t('tasks.sheet.delete')}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            className="min-h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-2xl border-2 border-b-[5px] border-green-dark bg-green active:translate-y-0.5"
          >
            <Text className="font-extrabold text-base text-white">{t('tasks.sheet.close')}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
