import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { dayKey } from '../lib/date'
import { CHEST_GEMS, dailyQuests } from '../lib/motivation'
import { useApp } from '../lib/store'
import { claimChest, questStatus, session, syncAvailable } from '../lib/sync'
import { Button } from './Button'
import { GemIcon } from './icons'

export function DailyQuests() {
  const state = useApp()
  const quests = dailyQuests(state)
  const day = dayKey()
  const signedIn = syncAvailable && !!session()
  const [claimedOnServer, setClaimedOnServer] = useState('')
  const claimed = state.chestDay === day || claimedOnServer === day
  const ready = quests.every((quest) => quest.progress === quest.target)
  const [opened, setOpened] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!signedIn) return
    let active = true
    void questStatus().then((status) => { if (active && status.claimed) setClaimedOnServer(status.day) }).catch(() => {})
    return () => { active = false }
  }, [signedIn, day])

  async function open() {
    if (!signedIn) {
      if (state.openChest()) setOpened(true)
      return
    }
    setBusy(true)
    setError('')
    try {
      await claimChest()
      setOpened(true)
    } catch {
      const status = await questStatus().catch(() => null)
      if (status?.claimed) setClaimedOnServer(status.day)
      else setError('Не удалось открыть сундук. Проверь подключение и попробуй ещё раз.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="mb-5 rounded-3xl border-2 border-paper-3 bg-card p-4 sm:p-6">
      <h2 className="font-display text-lg font-bold">Задания дня</h2>
      <ul className="my-4 space-y-2">
        {quests.map((quest) => (
          <li key={quest.label} className="flex items-center justify-between gap-3 rounded-xl bg-paper px-3 py-2 text-sm">
            <span>{quest.label}</span>
            <span className="shrink-0 font-bold text-ink-soft">{quest.progress === quest.target ? '✓ Готово' : `${quest.progress} / ${quest.target}`}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <motion.span aria-hidden="true" initial={false} animate={opened ? { scale: [1, 1.35, 1], rotate: [0, -15, 0] } : { scale: 1 }} transition={{ duration: 0.45 }}
          className="relative grid size-12 place-items-center rounded-xl bg-gold/25 text-ink">
          <motion.span initial={false} animate={{ y: claimed ? -7 : 0, rotate: claimed ? -15 : 0 }} className="absolute top-3 h-2 w-8 rounded-t-sm border-2 border-current bg-gold" />
          {claimed ? <GemIcon size={18} /> : <span className="mt-3 h-4 w-8 rounded-b-sm border-2 border-current bg-gold" />}
        </motion.span>
        {claimed ? <p role="status" className="font-bold text-ink">Сундук открыт · +{CHEST_GEMS} кристаллов</p> :
          <Button variant="gold" disabled={!ready || busy} onClick={() => void open()}>{busy ? 'Открываем…' : `Открыть сундук · ${CHEST_GEMS}`}</Button>}
      </div>
      {error && <p role="status" className="mt-3 text-sm text-ink-soft">{error}</p>}
    </section>
  )
}
