import { useState, useSyncExternalStore } from 'react'
import { canInstall, canRemind, installApp, pwaSubscribe, reminderTime, saveReminder } from '../lib/pwa'
import { Button } from './Button'

export function PwaSettings() {
  const install = useSyncExternalStore(pwaSubscribe, canInstall, () => false)
  const saved = useSyncExternalStore(pwaSubscribe, reminderTime, () => '')
  const [time, setTime] = useState(saved || '19:00')
  const [message, setMessage] = useState('')

  async function update(value: string) {
    try {
      setMessage(await saveReminder(value) ? value ? `Напоминание включено на ${value}.` : 'Напоминание выключено.' : 'Разреши уведомления в настройках браузера.')
    } catch {
      setMessage('Не удалось изменить напоминание.')
    }
  }

  return (
    <section className="rounded-3xl border-2 border-paper-3 bg-card p-4 sm:p-6">
      <h2 className="font-display text-lg font-bold">Приложение и напоминания</h2>
      <p className="mt-2 text-sm text-ink-soft">После первой загрузки основной курс доступен офлайн. Уровни HSK 4–6 сохраняются после открытия.</p>
      {install ? (
        <Button className="mt-3" onClick={() => void installApp().catch(() => setMessage('Не удалось открыть окно установки.'))}>Установить Mòlì</Button>
      ) : <p className="mt-2 text-sm text-ink-soft">Если браузер поддерживает установку, ищи «Установить приложение» или «На экран Домой» в его меню.</p>}
      {canRemind() && (
        <div className="mt-4 border-t border-paper-3 pt-4">
          <p className="mb-2 text-sm text-ink-soft">Напоминания работают, пока приложение открыто. Разрешение запрашивается только после нажатия.</p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm font-bold">
              Время
              <input className="min-h-11 rounded-xl border border-paper-3 bg-paper px-2" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
            <Button variant="ink" disabled={!time || saved === time} onClick={() => void update(time)}>{saved ? 'Сохранить время' : 'Включить'}</Button>
            {saved && <Button variant="ghost" onClick={() => void update('')}>Выключить</Button>}
          </div>
          {saved && <p className="mt-2 text-sm font-bold">Включено · {saved}</p>}
        </div>
      )}
      {message && <p role="status" className="mt-2 text-sm text-ink-soft">{message}</p>}
    </section>
  )
}
