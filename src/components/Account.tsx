import { useEffect, useState, useSyncExternalStore } from 'react'
import { authError, checkPassword, clipLegacyName } from '../lib/auth'
import { SESSION_EVENT, passwordResetAvailable, progressUploadFailed, push, requestPasswordReset, session, signIn, signOut, subscribeProgressUpload, syncAvailable, upgradeLegacyAccount } from '../lib/sync'
import { Button } from './Button'

type Mode = 'login' | 'register' | 'legacy' | 'reset'
const field = 'min-w-0 rounded-2xl border-2 border-paper-3 bg-paper px-4 py-3'
const titles: Record<Mode, string> = { login: 'Войти', register: 'Создать аккаунт', legacy: 'Привязать почту', reset: 'Отправить ссылку' }

export function AccountCard() {
  const [me, setMe] = useState(session)
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [resetEnabled, setResetEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const uploadFailed = useSyncExternalStore(subscribeProgressUpload, progressUploadFailed)
  useEffect(() => {
    const refresh = () => setMe(session())
    window.addEventListener(SESSION_EVENT, refresh)
    return () => window.removeEventListener(SESSION_EVENT, refresh)
  }, [])
  useEffect(() => {
    if (!me) void passwordResetAvailable().then(setResetEnabled).catch(() => {})
  }, [me])

  const switchMode = (next: Mode) => {
    setError('')
    setNotice('')
    setPassword('')
    setNewPassword('')
    setMode(next)
  }

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError(authError(e))
    } finally {
      setBusy(false)
    }
  }

  const submit = () => run(async () => {
    if (mode === 'reset') {
      await requestPasswordReset(email)
      setNotice('Если аккаунт с такой почтой существует, мы отправили ссылку для сброса пароля.')
      return
    }
    if (mode === 'legacy') {
      checkPassword(newPassword)
      await upgradeLegacyAccount(name, password, email, newPassword)
    } else {
      checkPassword(password)
      await signIn(mode, email, password)
    }
    switchMode('login')
  })

  return (
    <section className="mt-8 rounded-3xl border-2 border-paper-3 bg-card p-6" aria-labelledby="account-heading">
      <h2 id="account-heading" className="font-display text-xl font-bold">Аккаунт</h2>
      {!syncAvailable ? (
        <p className="mt-3 text-ink-soft">Синхронизация недоступна. Прогресс хранится на этом устройстве.</p>
      ) : me ? (
        <>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-ink-soft"><strong className="text-ink">{me.name}</strong>{!uploadFailed && ' · прогресс синхронизируется'}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="paper" disabled={busy} onClick={() => void run(() => signOut())}>Выйти</Button>
              <Button variant="paper" disabled={busy} onClick={() => void run(() => signOut(true))}>Выйти на всех устройствах</Button>
            </div>
          </div>
          {uploadFailed && (
            <div className="mt-3">
              <p role="status" className="font-semibold text-wrong-dark">Не удалось отправить прогресс. Он сохранён на этом устройстве.</p>
              <Button className="mt-2" variant="paper" onClick={() => void push().catch(() => {})}>Повторить синхронизацию</Button>
            </div>
          )}
        </>
      ) : (
        <>
          {mode === 'legacy' && <p className="mt-3 text-ink-soft">Введите прежние имя и пароль, затем укажите почту и пароль для входа. Прогресс останется в аккаунте.</p>}
          <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void submit() }}>
            {mode === 'legacy' && (
              <input className={field} placeholder="Прежнее имя" aria-label="Прежнее имя" autoComplete="username" required value={name} onChange={(e) => setName(clipLegacyName(e.target.value))} />
            )}
            {mode === 'legacy' && (
              <input className={field} placeholder="Прежний пароль" aria-label="Прежний пароль" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            )}
            <input className={field} type="email" placeholder="Электронная почта" aria-label="Электронная почта" autoComplete={mode === 'login' ? 'username' : 'email'} required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
            {mode !== 'reset' && (
              <input className={field} placeholder={mode === 'legacy' ? 'Новый пароль' : 'Пароль'} aria-label={mode === 'legacy' ? 'Новый пароль' : 'Пароль'}
                type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={8}
                value={mode === 'legacy' ? newPassword : password} onChange={(e) => (mode === 'legacy' ? setNewPassword : setPassword)(e.target.value)} />
            )}
            <div className="sm:col-span-2"><Button type="submit" variant="sky" disabled={busy}>{titles[mode]}</Button></div>
          </form>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {mode === 'login' ? (
              <>
                <button type="button" className="underline" disabled={busy} onClick={() => switchMode('register')}>Создать аккаунт</button>
                <button type="button" className="underline" disabled={busy} onClick={() => switchMode('legacy')}>Раньше входили по имени?</button>
                {resetEnabled && <button type="button" className="underline" disabled={busy} onClick={() => switchMode('reset')}>Забыли пароль?</button>}
              </>
            ) : <button type="button" className="underline" disabled={busy} onClick={() => switchMode('login')}>Вернуться ко входу</button>}
          </div>
          {notice && <p className="mt-3 text-ink-soft" role="status">{notice}</p>}
        </>
      )}
      {error && <p className="mt-3 font-semibold text-wrong-dark" role="alert">{error}</p>}
    </section>
  )
}
