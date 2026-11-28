import clsx from 'clsx'
import { motion } from 'framer-motion'
import { PageHeader } from '../components/AppShell'
import { RightRail } from '../components/RightRail'
import { addDays } from '../lib/date'
import { leagueTiers, localLeague, nextLeagueTier, weekStart } from '../lib/motivation'
import { useApp } from '../lib/store'
import { leagueTable, session, syncAvailable, type LeagueRow } from '../lib/sync'
import { useEffect, useState } from 'react'

export default function League() {
  const s = useApp()
  const start = weekStart()
  const elapsed = Math.round((Date.now() - new Date(start + 'T00:00:00').getTime()) / 86400000 * 10) / 10
  const signedIn = syncAvailable && !!session()
  const [live, setLive] = useState<{ rows: LeagueRow[]; tier: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const settleLeague = s.settleLeague
  useEffect(() => {
    if (!signedIn) {
      settleLeague(start)
      return
    }
    let cancelled = false
    Promise.all([leagueTable(start), leagueTable(addDays(start, -7))]).then(([rows, previous]) => {
      const rank = previous.findIndex((row) => row.me)
      const tier = rank < 0 ? 1 : nextLeagueTier(1, rank + 1, previous.length, previous[rank].xp)
      if (!cancelled) setLive({ rows, tier })
    }).catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [signedIn, start, settleLeague])
  const rows = signedIn ? live?.rows ?? [] : localLeague(s, start, Math.min(7, elapsed + 0.3))
  const tier = signedIn ? live?.tier ?? 1 : s.localLeague.tier
  const movement = signedIn ? tier - 1 : s.localLeague.movement
  const daysLeft = 7 - ((new Date().getDay() + 6) % 7)

  return (
    <div className="layout-page layout-with-rail">
      <div className="min-w-0 flex-1">
        <PageHeader title={`Лига ${leagueTiers[tier]}`}>
          <span className="rounded-full bg-paper-2 px-4 py-2 font-display text-sm font-semibold">Осталось {daysLeft} дн.</span>
        </PageHeader>
        <div className="mode-card mb-6 flex items-center gap-4 overflow-hidden rounded-3xl p-5 text-white" style={{ '--m': '#22a06b', '--m-shadow': '#17784f' } as React.CSSProperties}>
          <span className="font-brush text-6xl">玉</span>
          <div>
            <p className="mode-desc font-display text-lg font-bold text-white">Топ-5 поднимаются, последние 3 опускаются</p>
            <p className="mode-desc mt-1 text-sm text-white">{signedIn ? 'Таблица участников' : 'Тренировочная таблица · соперники-боты'}</p>
            {movement !== 0 && <p role="status" className="mode-desc mt-1 font-bold text-white">{movement > 0 ? 'Ты поднялся в новую лигу!' : 'Ты перешёл в лигу ниже.'}</p>}
          </div>
        </div>
        {signedIn && !live && <p role="status" className="mb-4 text-ink-soft">{failed ? 'Не удалось загрузить таблицу. Обнови страницу.' : 'Загружаем таблицу…'}</p>}
        {live && !rows.some((row) => row.me) && <p className="mb-4 text-ink-soft">Чтобы попасть в таблицу, заработай XP на этой неделе.</p>}
        <ol className="league-list overflow-hidden rounded-3xl border-2 border-paper-3 bg-card">
          {rows.map((r, i) => (
            <motion.li
              key={r.name}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.03 }}
              className={clsx('flex items-center gap-4 border-b-2 border-paper-2 px-5 py-3.5 last:border-0', r.me && 'bg-sky-soft', i === 5 && 'border-b-jade')}
            >
              <span className={clsx('w-7 text-center font-display font-bold', i < 3 ? 'text-gold' : 'text-ink-soft')}>{i + 1}</span>
              <span className={clsx('grid size-10 place-items-center rounded-full font-display font-bold text-white')} style={{ background: r.me ? '#3d7bf7' : ['#e63b2e', '#22a06b', '#8b5cf6', '#f2b33d', '#ec4899', '#0ea5a4'][i % 6] }}>
                {r.name[0]}
              </span>
              <span className={clsx('flex-1 font-semibold', r.me && 'text-sky-dark')}>{r.name}{r.me && ' (ты)'}</span>
              <span className="font-display font-bold text-ink-soft">{r.xp} XP</span>
            </motion.li>
          ))}
        </ol>
      </div>
      <RightRail />
    </div>
  )
}
