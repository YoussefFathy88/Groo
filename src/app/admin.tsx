import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, useWindowDimensions, View } from 'react-native';

import { Btn } from '@/components/groups/parts';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { formatNumber, isRTL, type Language } from '@/i18n/language';
import { barHeights, latest, returnRate, total, type DayCount } from '@/lib/adminMetrics';
import { useAdminMetrics, useIsAdmin } from '@/lib/useAdmin';

const card = 'rounded-3xl border-2 border-b-[6px] border-line bg-white p-5';

/** "50%" / "٥٠٪" in the app language. */
function percent(value: number, lang: Language) {
  return new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-US', { style: 'percent' }).format(value / 100);
}

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/me');
}

/** Admin dashboard (G2). Admin accounts only; everyone else sees "Not found". Aggregates only. */
export default function Admin() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const n = (v: number) => formatNumber(v, lang);
  const wide = useWindowDimensions().width >= 768;
  const isAdmin = useIsAdmin();
  const metrics = useAdminMetrics(isAdmin.data === true);

  if (isAdmin.isPending) {
    return (
      <Screen>
        <ActivityIndicator color="#15A655" accessibilityLabel={t('admin.loading')} />
      </Screen>
    );
  }

  if (isAdmin.data !== true) {
    return (
      <Screen>
        <View className={`${card} items-center gap-3`}>
          <Text accessibilityRole="header" className="text-center font-extrabold text-2xl text-ink">
            {t('admin.notFound')}
          </Text>
          <Text className="text-center font-semibold text-base text-muted">{t('admin.notFoundBody')}</Text>
          <Btn label={t('admin.goHome')} onPress={() => router.replace('/')} />
        </View>
      </Screen>
    );
  }

  const m = metrics.data;
  const d1 = m ? returnRate(m.cohorts, 'd1') : null;
  const d7 = m ? returnRate(m.cohorts, 'd7') : null;
  const tile = wide ? 'min-w-[200px] flex-1' : 'min-w-[150px] flex-1';

  return (
    <Screen>
      <View className="flex-row items-center gap-3">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('admin.back')}
          onPress={close}
          className="h-12 w-12 items-center justify-center rounded-2xl border-2 border-b-[5px] border-line bg-white active:translate-y-0.5"
        >
          <View style={isRTL(lang) ? { transform: [{ scaleX: -1 }] } : undefined}>
            <Icon name="back" color="#1F2A24" size={22} strokeWidth={2.8} />
          </View>
        </Pressable>
        <View className="min-w-0 flex-1">
          <Text accessibilityRole="header" className="text-start font-extrabold text-2xl text-ink">
            {t('admin.title')}
          </Text>
          <Text className="text-start font-semibold text-sm text-muted">{t('admin.subtitle')}</Text>
        </View>
      </View>

      {metrics.isPending && <ActivityIndicator color="#15A655" accessibilityLabel={t('admin.loading')} />}

      {metrics.isError && (
        <View className={`${card} items-center gap-3`}>
          <Text className="text-center font-bold text-base text-amber-dark">{t('admin.loadError')}</Text>
          <Btn label={t('admin.retry')} kind="secondary" onPress={() => void metrics.refetch()} />
        </View>
      )}

      {m && (
        <>
          <View className="flex-row flex-wrap gap-3">
            <Stat className={tile} label={t('admin.totalUsers')} value={n(m.total_users)} />
            <Stat className={tile} label={t('admin.signups30')} value={n(total(m.signups_by_day))} />
            <Stat className={tile} label={t('admin.activeToday')} value={n(latest(m.daily_active))} />
            <Stat
              className={tile}
              label={t('admin.activeGroups')}
              value={n(m.active_groups)}
              hint={t('admin.activeGroupsHint')}
            />
          </View>

          <View className={`${card} gap-3`}>
            <View className="flex-row flex-wrap gap-3">
              <Rate className={tile} label={t('admin.d1')} rate={d1} n={n} />
              <Rate className={tile} label={t('admin.d7')} rate={d7} n={n} />
            </View>
            <Text className="text-start font-semibold text-sm text-muted">{t('admin.returnExplain')}</Text>
          </View>

          <View className={wide ? 'flex-row gap-3' : 'gap-3'}>
            <Bars title={t('admin.signupsChart')} series={m.signups_by_day} color="#15A655" n={n} />
            <Bars
              title={t('admin.activeChart')}
              hint={t('admin.activeChartHint')}
              series={m.daily_active}
              color="#EE9603"
              n={n}
            />
          </View>

          <View className={`${card} gap-3`}>
            <Text className="text-start font-extrabold text-lg text-ink">{t('admin.totals')}</Text>
            <View className="flex-row flex-wrap gap-3">
              <Small label={t('admin.habits')} value={n(m.total_habits)} />
              <Small label={t('admin.checkIns')} value={n(m.total_check_ins)} />
              <Small label={t('admin.tasks')} value={n(m.total_tasks)} />
              <Small label={t('admin.groups')} value={n(m.total_groups)} />
              <Small
                label={t('admin.waitlist')}
                value={n(m.waitlist_total)}
                hint={
                  m.waitlist_confirmed === null
                    ? undefined
                    : t('admin.waitlistConfirmed', {
                        confirmed: n(m.waitlist_confirmed),
                        pending: n(m.waitlist_total - m.waitlist_confirmed),
                      })
                }
              />
            </View>
          </View>

          <View className="flex-row flex-wrap items-center justify-between gap-3">
            <Text className="text-start font-semibold text-xs text-muted">
              {t('admin.updated', {
                time: new Date(m.generated_at).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US'),
              })}
            </Text>
            <Btn
              label={t('admin.refresh')}
              kind="secondary"
              busy={metrics.isFetching}
              onPress={() => void metrics.refetch()}
            />
          </View>
        </>
      )}
    </Screen>
  );
}

function Stat({ label, value, hint, className }: { label: string; value: string; hint?: string; className: string }) {
  return (
    <View className={`${card} gap-1 ${className}`}>
      <Text className="text-start font-bold text-sm text-muted">{label}</Text>
      <Text className="text-start font-extrabold text-3xl text-ink">{value}</Text>
      {hint && <Text className="text-start font-semibold text-xs text-muted">{hint}</Text>}
    </View>
  );
}

function Rate({
  label,
  rate,
  n,
  className,
}: {
  label: string;
  rate: { percent: number; of: number } | null;
  n: (v: number) => string;
  className: string;
}) {
  const { t, i18n } = useTranslation();
  return (
    <View className={`gap-1 rounded-2xl bg-green-tint p-4 ${className}`}>
      <Text className="text-start font-bold text-sm text-green-dark">{label}</Text>
      {rate ? (
        <>
          <Text className="text-start font-extrabold text-3xl text-ink">{percent(rate.percent, i18n.language as Language)}</Text>
          <Text className="text-start font-semibold text-xs text-muted">{t('admin.rateOf', { n: n(rate.of) })}</Text>
        </>
      ) : (
        <Text className="text-start font-bold text-base text-muted">{t('admin.noData')}</Text>
      )}
    </View>
  );
}

function Small({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View className="min-w-[120px] flex-1 gap-0.5 rounded-2xl bg-[#F2F4F2] p-3">
      <Text className="text-start font-bold text-xs text-muted">{label}</Text>
      <Text className="text-start font-extrabold text-xl text-ink">{value}</Text>
      {hint && <Text className="text-start font-semibold text-xs text-muted">{hint}</Text>}
    </View>
  );
}

const CHART_HEIGHT = 96;

/** Small bar chart from plain views (oldest day at the start side, today at the end). */
function Bars({
  title,
  hint,
  series,
  color,
  n,
}: {
  title: string;
  hint?: string;
  series: DayCount[];
  color: string;
  n: (v: number) => string;
}) {
  const { t } = useTranslation();
  const heights = barHeights(series);
  return (
    <View className={`${card} flex-1 gap-2`}>
      <Text className="text-start font-extrabold text-base text-ink">{title}</Text>
      {hint && <Text className="text-start font-semibold text-xs text-muted">{hint}</Text>}
      <View
        accessible
        accessibilityLabel={t('admin.chartLabel', { title, total: n(total(series)), today: n(latest(series)) })}
        className="flex-row items-end gap-[2px] border-b-2 border-line"
        style={{ height: CHART_HEIGHT }}
      >
        {heights.map((h, i) => (
          <View
            key={series[i].day}
            className="flex-1 rounded-t-sm"
            style={{ height: Math.max(h * CHART_HEIGHT, 2), backgroundColor: h > 0 ? color : '#E5E5E5' }}
          />
        ))}
      </View>
      <View className="flex-row justify-between">
        <Text className="font-semibold text-xs text-muted">{series[0]?.day.slice(5) ?? ''}</Text>
        <Text className="font-semibold text-xs text-muted">{series[series.length - 1]?.day.slice(5) ?? ''}</Text>
      </View>
    </View>
  );
}
