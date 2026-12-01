import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { BarChart3, Info } from 'lucide-react';
import { getAnalyticsSummary, getDailyUsage, getTopLanguages } from '@/lib/api';
import { EmptyState, LoadingState } from '@/components/common/EmptyState';
import { LangGlyph, PageHeader, languageName } from '@/components/common/ui';
import { CountUp } from '@/components/motion/CountUp';
import { cn } from '@/lib/utils';

interface DayCount {
  date: string;
  count: number;
}

// Shown, clearly labelled, only when the analytics API cannot be reached
// (for example on the hosted demo, which has no backend).
const SAMPLE = {
  summary: { total_translations: 168, total_characters: 34200, avg_latency_ms: 78, languages_used: 16 },
  counts: [3, 0, 5, 8, 4, 2, 0, 6, 9, 7, 3, 1, 4, 10, 12, 6, 5, 0, 2, 8, 11, 9, 4, 3, 7, 13, 8, 5, 6, 7],
  languages: {
    target_languages: [
      { language: 'pa', count: 61 },
      { language: 'hi', count: 49 },
      { language: 'en', count: 31 },
      { language: 'ta', count: 16 },
      { language: 'es', count: 11 },
    ],
  },
};

const STAT_TONES = [
  'bg-primary-surface text-primary-surface-foreground',
  'bg-marigold text-marigold-foreground',
  'bg-frame text-frame-foreground',
  'bg-card text-foreground',
];

const DAYS = 30;

/** The API omits days without activity; the axis needs all of them. */
function fillDays(rows: DayCount[]): DayCount[] {
  const byDate = new Map(rows.map((r) => [r.date, r.count]));
  return Array.from({ length: DAYS }, (_, i) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - (DAYS - 1 - i));
    const date = d.toISOString().slice(0, 10);
    return { date, count: byDate.get(date) ?? 0 };
  });
}

const formatDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });

export default function DashboardPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [summary, setSummary] = useState<any>(null);
  const [dailyData, setDailyData] = useState<DayCount[]>([]);
  const [topLangs, setTopLangs] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isSample, setIsSample] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const [s, d, l] = await Promise.all([getAnalyticsSummary(), getDailyUsage(), getTopLanguages()]);
        if (typeof s !== 'object' || !Array.isArray(d?.daily_usage)) throw new Error('Unexpected analytics response');
        setSummary(s);
        setDailyData(fillDays(d.daily_usage));
        setTopLangs(l);
      } catch {
        setIsSample(true);
        setSummary(SAMPLE.summary);
        const days = fillDays([]);
        setDailyData(days.map((day, i) => ({ ...day, count: SAMPLE.counts[i] })));
        setTopLangs(SAMPLE.languages);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <PageHeader title={t('nav.dashboard')} description="What you have translated, and how quickly." />
        <LoadingState text="Loading activity" />
      </div>
    );
  }

  const latency = Math.round(summary?.avg_latency_ms || 0);
  const stats = [
    { label: t('dashboard.totalTranslations'), value: <CountUp value={summary?.total_translations ?? 0} /> },
    { label: t('dashboard.totalCharacters'), value: <CountUp value={summary?.total_characters ?? 0} /> },
    { label: t('dashboard.avgLatency'), value: latency ? <CountUp value={latency} suffix=" ms" /> : 'No data' },
    { label: t('dashboard.languagesUsed'), value: <CountUp value={summary?.languages_used ?? 0} /> },
  ];

  const maxDaily = Math.max(...dailyData.map((d) => d.count), 1);
  const peak = dailyData.findIndex((d) => d.count === maxDaily);
  const targets: { language: string; count: number }[] = (topLangs?.target_languages || []).slice(0, 5);
  const maxLang = targets[0]?.count || 1;
  const isEmpty = !isSample && !summary?.total_translations;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHeader title={t('nav.dashboard')} description="What you have translated, and how quickly." />

      {isSample && (
        <div role="status" className="flex items-start gap-3 rounded-xl bg-sun-soft px-4 py-3 text-sm text-sun">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>
            <strong>Sample data.</strong> The translation engine is not reachable, so these figures are only an example.
          </p>
        </div>
      )}

      {isEmpty ? (
        <EmptyState
          icon={BarChart3}
          title="Nothing to chart yet"
          description="Translate something and your activity will show up here."
          action={{ label: 'Start translating', onClick: () => navigate('/translate') }}
        />
      ) : (
        <>
          {/* Figures */}
          <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-[1.5fr_1.5fr_1fr_1fr]">
            {stats.map(({ label, value }, i) => (
              <div
                key={label}
                className={cn('flex min-h-36 flex-col-reverse justify-between gap-4 rounded-3xl p-5 sm:min-h-40 sm:p-6', STAT_TONES[i])}
              >
                <dt className="text-base font-medium leading-tight">{label}</dt>
                <dd className={cn('font-extrabold leading-none tracking-tight', i < 2 ? 'text-4xl sm:text-6xl' : 'text-4xl sm:text-5xl')}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="grid gap-3 sm:gap-4 lg:grid-cols-3">
            {/* Daily activity */}
            <section className="panel p-5 sm:p-6 lg:col-span-2">
              <h2 className="text-2xl font-bold tracking-tight text-foreground">Translations per day</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">Last {DAYS} days</p>

              <div
                className="mt-10 flex h-64 items-end gap-[2px] border-b border-input"
                role="img"
                aria-label={`Translations per day over ${DAYS} days. Highest: ${maxDaily} on ${formatDay(dailyData[peak].date)}.`}
              >
                {dailyData.map((d, i) => (
                  <div key={d.date} className="group relative flex h-full flex-1 items-end justify-center">
                    <span className="absolute inset-0 rounded-t-sm transition-colors group-hover:bg-muted" />
                    {/* Full-height bar scaled from the baseline so only transform animates */}
                    <motion.span
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ delay: i * 0.012, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                      style={{ height: `${(d.count / maxDaily) * 88}%`, transformOrigin: 'bottom' }}
                      className="relative w-full max-w-4 rounded-t-[4px] bg-primary"
                    />
                    {i === peak && d.count > 0 && (
                      <span className="pointer-events-none absolute top-0 text-xs font-semibold tabular-nums text-foreground group-hover:opacity-0">
                        {d.count}
                      </span>
                    )}
                    <span
                      className={cn(
                        'pointer-events-none absolute -top-9 z-10 hidden whitespace-nowrap rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs text-foreground shadow-float group-hover:block',
                        i < 3 ? 'left-0' : i > DAYS - 4 ? 'right-0' : ''
                      )}
                    >
                      <strong className="tabular-nums">{d.count}</strong> on {formatDay(d.date)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between text-xs tabular-nums text-muted-foreground">
                <span>{formatDay(dailyData[0].date)}</span>
                <span>{formatDay(dailyData[Math.floor(DAYS / 2)].date)}</span>
                <span>{formatDay(dailyData[DAYS - 1].date)}</span>
              </div>

              <details className="mt-4 text-sm">
                <summary className="cursor-pointer font-semibold text-muted-foreground hover:text-foreground">View as table</summary>
                <table className="mt-3 w-full max-w-xs text-left tabular-nums">
                  <thead className="text-muted-foreground">
                    <tr>
                      <th className="py-1 font-medium">Day</th>
                      <th className="py-1 text-right font-medium">Translations</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dailyData.filter((d) => d.count > 0).map((d) => (
                      <tr key={d.date}>
                        <td className="py-0.5">{formatDay(d.date)}</td>
                        <td className="py-0.5 text-right">{d.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </section>

            {/* Top languages */}
            <section className="panel p-5 sm:p-6">
              <h2 className="text-2xl font-bold tracking-tight text-foreground">{t('dashboard.topLanguages')}</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">Translated into</p>

              <ol className="mt-6 space-y-5">
                {targets.map((l, i) => (
                  <li key={l.language} title={`${languageName(l.language)}: ${l.count} translations`}>
                    <div className="flex items-center gap-2.5 text-base">
                      <LangGlyph code={l.language} />
                      <span className="font-semibold text-foreground">{languageName(l.language)}</span>
                      <span className="ml-auto tabular-nums text-muted-foreground">{l.count}</span>
                    </div>
                    <motion.span
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ delay: 0.1 + i * 0.05, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                      style={{ width: `${(l.count / maxLang) * 100}%`, transformOrigin: 'left' }}
                      className="mt-2 block h-2.5 rounded-r-[4px] bg-frame dark:bg-marigold"
                    />
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
