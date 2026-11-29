import clsx from 'clsx'
import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { PageHeader } from '../components/AppShell'
import { Button } from '../components/Button'
import { AccountCard } from '../components/Account'
import { CompanionPicker } from '../components/Companion'
import { CourseLevelPicker } from '../components/CourseLevelPicker'
import { PwaSettings } from '../components/PwaSettings'
import { ThemeOptions } from '../components/ThemeOptions'
import { AchievementIcon, BoltIcon, FlameIcon, GemIcon, HeartIcon, SnowIcon, TrophyIcon } from '../components/icons'
import { achievements } from '../data/achievements'
import { advancedLessonCount } from '../data/course'
import { lessons } from '../data/curriculum'
import { lastNDays, weekdayShort } from '../lib/date'
import { FREEZE_COST, MAX_FREEZES } from '../lib/motivation'
import { preferredHskLevel } from '../lib/progress'
import { hasChineseVoice } from '../lib/speech'
import { useApp } from '../lib/store'
import { session, signOut } from '../lib/sync'

export default function Profile() {
  const s = useApp()
  const [name, setName] = useState(s.name)
  const [confirmReset, setConfirmReset] = useState(false)
  const { hash } = useLocation()
  useEffect(() => {
    if (hash === '#companions') document.getElementById('companions')?.scrollIntoView()
  }, [hash])
  const days = lastNDays(7)
  const max = Math.max(s.dailyGoal, ...days.map((d) => s.xpByDay[d] ?? 0))
  const done = Object.keys(s.lessons).length
  const stats = [
    { icon: <FlameIcon size={28} />, value: s.streak, label: 'дней подряд' },
    { icon: <BoltIcon size={28} />, value: s.xp, label: 'всего XP' },
    { icon: <TrophyIcon size={28} className="text-gold" />, value: `${done}/${lessons.length + advancedLessonCount}`, label: 'уроков' },
    { icon: <span className="font-hanzi text-2xl font-semibold text-red">字</span>, value: Object.keys(s.words).length, label: 'слов изучено' },
  ]
  return (
    <div className="layout-page">
      <PageHeader title={s.name} />
      <Link to="/stats" className="layout-back mb-3 font-bold text-red">Подробная статистика →</Link>
      <CompanionPicker />
      <AccountCard />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map((x, i) => (
          <motion.div key={x.label} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }} className="flex items-center gap-3 rounded-3xl border-2 border-paper-3 bg-card p-4">
            {x.icon}
            <div>
              <p className="font-display text-xl font-bold">{x.value}</p>
              <p className="text-xs text-ink-soft">{x.label}</p>
            </div>
          </motion.div>
        ))}
      </div>

      <section className="mt-8 rounded-3xl border-2 border-paper-3 bg-card p-6">
        <h2 className="font-display text-lg font-bold">Опыт за неделю</h2>
        <div className="mt-6 flex h-48 items-end gap-3">
          {days.map((d, i) => {
            const v = s.xpByDay[d] ?? 0
            return (
              <div key={d} className="flex flex-1 flex-col items-center gap-2">
                <span className="text-xs font-bold text-ink-soft">{v || ''}</span>
                <motion.div className={clsx('w-full rounded-xl', v >= s.dailyGoal ? 'bg-gold' : 'bg-sky')} initial={{ height: 0 }} animate={{ height: `${(v / max) * 140}px` }} transition={{ delay: i * 0.05, type: 'spring', damping: 18 }} style={{ minHeight: 6 }} />
                <span className="text-xs font-semibold text-ink-soft">{weekdayShort(d)}</span>
              </div>
            )
          })}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="mb-4 font-display text-lg font-bold">Достижения</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {achievements.map((a) => {
            const got = !!s.achievements[a.id]
            return (
              <div key={a.id} className={clsx('rounded-3xl border-2 p-4 text-center', got ? 'border-gold bg-card' : 'border-paper-3 bg-paper-2 opacity-65')}>
                <div className={clsx('mx-auto grid size-11 place-items-center rounded-xl', got ? 'bg-gold/25 text-ink' : 'bg-card text-ink-soft')}><AchievementIcon symbol={a.icon} size={24} /></div>
                <p className="mt-2 font-display text-sm font-bold">{a.title}</p>
                <p className="text-xs text-ink-soft">{a.desc}</p>
              </div>
            )
          })}
        </div>
      </section>

      <section className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-3xl border-2 border-paper-3 bg-card p-6">
          <h2 className="font-display text-lg font-bold">Настройки</h2>
          <details className="mt-4">
            <summary className="cursor-pointer py-2 text-sm font-semibold text-ink-soft">Тема оформления</summary>
            <ThemeOptions />
          </details>
          <p className="mt-5 mb-2 text-sm font-semibold text-ink-soft">Уровень курса</p>
          <CourseLevelPicker level={preferredHskLevel(s)} select={s.setHskLevel} />
          <label className="mt-5 block text-sm font-semibold text-ink-soft">Имя</label>
          <div className="mt-1 flex gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} className="min-w-0 flex-1 rounded-xl border-2 border-paper-3 px-4 py-2.5 outline-none focus:border-sky" />
            <Button variant="ink" className="px-4 py-2.5" onClick={() => s.setName(name)}>OK</Button>
          </div>
          <label className="mt-5 block text-sm font-semibold text-ink-soft">Цель дня</label>
          <div className="layout-tabs mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Цель дня">
            {[10, 30, 50, 80].map((g) => (
              <button key={g} aria-pressed={s.dailyGoal === g} onClick={() => s.setDailyGoal(g)} className={clsx('rounded-xl border-2 py-2 font-display text-sm font-bold', s.dailyGoal === g ? 'border-ink bg-ink text-paper' : 'border-paper-3')}>
                {g} XP
              </button>
            ))}
          </div>
          <Toggle label="Звуковые эффекты" value={s.settings.sound} onChange={(v) => s.setSettings({ sound: v })} />
          <Toggle label="Вибрация при ответе" value={s.settings.haptics ?? true} onChange={(v) => s.setSettings({ haptics: v })} />
          <p className="mt-2 text-xs text-ink-soft">Звук и вибрация ответов отключаются при системном уменьшении движения.</p>
          <Toggle label="Показывать пиньинь" value={s.settings.showPinyin} onChange={(v) => s.setSettings({ showPinyin: v })} />
          <label className="mt-5 block text-sm font-semibold text-ink-soft">Скорость озвучки: {s.settings.speechRate.toFixed(2)}×</label>
          <input type="range" min={0.5} max={1.2} step={0.05} value={s.settings.speechRate} onChange={(e) => s.setSettings({ speechRate: Number(e.target.value) })} className="mt-2 w-full accent-red" />
          {!hasChineseVoice() && <p className="mt-3 rounded-xl bg-gold/20 p-3 text-sm">В браузере не найден китайский голос, озвучка может не работать. Лучше всего — Chrome, Edge или Safari.</p>}
        </div>
        <div className="flex flex-col gap-6">
          <PwaSettings />
          <div className="rounded-3xl border-2 border-paper-3 bg-card p-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold">Магазин <GemIcon size={20} /> <span className="text-sky">{s.gems}</span></h2>
            <div className="mt-4 flex items-center gap-3">
              <SnowIcon size={36} />
              <div className="flex-1">
                <p className="font-semibold">Заморозка серии</p>
                <p className="text-sm text-ink-soft">Сохранит серию, если пропустишь день. У тебя: {s.freezes}/{MAX_FREEZES}</p>
              </div>
              <Button variant="sky" className="px-4 py-2.5" aria-label={`Купить заморозку серии за ${FREEZE_COST} кристаллов`} disabled={s.gems < FREEZE_COST || s.freezes >= MAX_FREEZES} onClick={() => s.buyFreeze()}>{FREEZE_COST} <GemIcon size={16} /></Button>
            </div>
            <div className="mt-4 flex items-center gap-3">
              <HeartIcon size={36} className="shrink-0 text-wrong" />
              <div className="flex-1">
                <p className="font-semibold">Полные сердца</p>
                <p className="text-sm text-ink-soft">Сейчас: {s.hearts}/5</p>
              </div>
              <Button variant="sky" className="px-4 py-2.5" disabled={s.gems < 350 || s.hearts >= 5} onClick={() => s.refillHearts()}>350</Button>
            </div>
          </div>
          <div className="rounded-3xl border-2 border-wrong/30 p-6">
            <h2 className="font-display text-lg font-bold">Сбросить прогресс</h2>
            <p className="mt-1 text-sm text-ink-soft">Удалит весь прогресс, XP и достижения в этом браузере.{session() && ' Вы выйдете из аккаунта, сохранённая в нём копия останется.'}</p>
            {confirmReset ? (
              <div className="mt-4 flex gap-2">
                <Button variant="wrong" onClick={() => { if (session()) void signOut(); else s.reset(); setConfirmReset(false) }}>Да, сбросить</Button>
                <Button variant="ghost" onClick={() => setConfirmReset(false)}>Отмена</Button>
              </div>
            ) : (
              <Button variant="ghost" className="mt-4" onClick={() => setConfirmReset(true)}>Сбросить</Button>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button onClick={() => onChange(!value)} className="layout-target mt-3 flex w-full items-center justify-between gap-3 text-left" role="switch" aria-checked={value}>
      <span className="font-semibold">{label}</span>
      <span className={clsx('relative h-7 w-12 rounded-full transition-colors', value ? 'bg-jade' : 'bg-paper-3')}>
        <motion.span layout className="absolute top-1 size-5 rounded-full bg-card shadow" style={{ left: value ? 24 : 4 }} />
      </span>
    </button>
  )
}
