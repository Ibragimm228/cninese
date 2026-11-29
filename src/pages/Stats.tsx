import { Link } from 'react-router-dom'
import { PageHeader } from '../components/AppShell'
import { reviewForecast, weakWords } from '../lib/progress'
import { activityWeeks, type Accuracy } from '../lib/stats'
import { useApp } from '../lib/store'
import { useSavedCourse } from '../lib/useCourse'

const card = 'min-w-0 rounded-3xl border-2 border-paper-3 bg-card p-4 sm:p-6'
const heading = 'mb-3 font-display text-lg font-bold'
const intensity = ['bg-paper-2', 'bg-jade/30', 'bg-jade/60', 'bg-jade']

export default function Stats() {
  const state = useApp()
  useSavedCourse(state)
  const weeks = activityWeeks(state.xpByDay)
  const forecast = reviewForecast(state)
  const weak = weakWords(state).slice(0, 8)
  const chars = Object.entries(state.characterAccuracy)
    .sort(([, a], [, b]) => (a.correct / a.total) - (b.correct / b.total) || b.total - a.total)

  return (
    <div className="layout-page">
      <PageHeader title="Статистика" />
      <div className="grid gap-4 md:grid-cols-2">
        <section className={card}>
          <h2 className={heading}>Активность за 12 недель</h2>
          <p className="mb-3 text-sm text-ink-soft">{weeks.flat().filter((cell) => cell.xp).length} активных дней · понедельник в верхнем ряду</p>
          <div className="grid max-w-lg grid-cols-12 gap-1">
            {weeks.map((week) => (
              <div key={week[0].day} className="grid gap-1">
                {week.map(({ day, xp }) => (
                  <div key={day} className={`aspect-square rounded-sm ${xp === null ? 'invisible' : intensity[xp === 0 ? 0 : xp < 15 ? 1 : xp < 30 ? 2 : 3]}`}
                    role="img" aria-label={`${day}: ${xp ?? 0} XP`} title={`${day}: ${xp ?? 0} XP`} />
                ))}
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-ink-soft">Светлее — меньше XP, темнее — больше.</p>
        </section>
        <section className={card}>
          <h2 className={heading}>Прогноз повторений</h2>
          <dl className="space-y-2">
            {([['Уже пора', forecast.now], ['Ближайшие 24 часа', forecast.tomorrow], ['Далее, до 7 дней', forecast.week]] as const).map(([label, count]) => (
              <div key={label} className="flex items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2">
                <dt>{label}</dt><dd className="font-bold">{count}</dd>
              </div>
            ))}
          </dl>
          <Link to="/practice/review" className="layout-back mt-2 font-bold text-red">Начать повторение →</Link>
        </section>
        <section className={card}>
          <h2 className={heading}>Точность по тонам</h2>
          <dl>
            {[1, 2, 3, 4, 5].map((tone) => <AccuracyRow key={tone} label={tone === 5 ? 'Нейтральный тон' : `${tone}-й тон`} row={state.toneAccuracy[tone]} />)}
          </dl>
        </section>
        <section className={card}>
          <h2 className={heading}>Точность письма</h2>
          <p className="mb-2 text-sm text-ink-soft">Иероглифы, которые труднее написать без ошибок.</p>
          {chars.length ? (
            <dl className="max-h-60 overflow-auto">
              {chars.map(([char, row]) => <AccuracyRow key={char} label={<span lang="zh-Hans" className="font-hanzi text-xl">{char}</span>} row={row} />)}
            </dl>
          ) : <Link className="layout-back font-bold text-red" to="/practice/handwriting">Попробовать порядок черт →</Link>}
        </section>
        <section className={`${card} md:col-span-2`}>
          <h2 className={heading}>Сложные слова</h2>
          {weak.length ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {weak.map((word) => (
                <li key={word.id}>
                  <Link to={`/practice/mistakes?word=${encodeURIComponent(word.id)}`} className="row-card flex min-h-12 items-center justify-between gap-3 rounded-xl border border-paper-3 px-3 py-2">
                    <span className="min-w-0"><b lang="zh-Hans" className="font-hanzi text-xl">{word.hanzi}</b> <span className="text-sm text-ink-soft">{word.pinyin}</span></span>
                    <span className="shrink-0 text-sm font-bold text-red">Тренировать →</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="text-ink-soft">Здесь появятся слова, которые труднее вспомнить.</p>}
        </section>
      </div>
    </div>
  )
}

function AccuracyRow({ label, row }: { label: React.ReactNode; row?: Accuracy }) {
  return (
    <div className="flex min-h-10 items-center justify-between gap-3 border-b border-paper-3 px-1 last:border-b-0">
      <dt>{label}</dt>
      <dd className="text-sm font-bold text-ink-soft">{row ? `${Math.round(row.correct / row.total * 100)}% · ${row.correct}/${row.total}` : 'Нет попыток'}</dd>
    </div>
  )
}
