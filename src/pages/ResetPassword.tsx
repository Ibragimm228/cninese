import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Button } from '../components/Button'
import { authError, checkPassword } from '../lib/auth'
import { passwordResetAvailable, resetPassword } from '../lib/sync'

export default function ResetPassword() {
  const { hash } = useLocation()
  const token = hash.slice(1)
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { void passwordResetAvailable().then(setEnabled).catch(() => setEnabled(false)) }, [])

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      checkPassword(password)
      await resetPassword(token, password)
      window.history.replaceState(window.history.state, '', window.location.pathname)
      setPassword('')
      setDone(true)
    } catch (e) {
      setError(authError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-lg content-center p-5">
      <section className="rounded-3xl border-2 border-paper-3 bg-card p-6" aria-labelledby="reset-heading">
        <h1 id="reset-heading" className="font-display text-2xl font-bold">Новый пароль</h1>
        {done ? <p className="mt-3" role="status">Пароль изменён. Войдите снова с новым паролем.</p> : enabled === null ? (
          <p className="mt-3" role="status">Проверяем ссылку…</p>
        ) : !enabled ? (
          <p className="mt-3">Сброс пароля недоступен.</p>
        ) : !/^[a-f0-9]{64}$/.test(token) ? (
          <p className="mt-3">Ссылка недействительна.</p>
        ) : (
          <form className="mt-3 grid gap-3" onSubmit={(e) => { e.preventDefault(); void submit() }}>
            <input className="rounded-2xl border-2 border-paper-3 bg-paper px-4 py-3" type="password" placeholder="Новый пароль" aria-label="Новый пароль" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
            <Button type="submit" variant="sky" disabled={busy}>Сохранить пароль</Button>
          </form>
        )}
        {error && <p className="mt-3 font-semibold text-wrong-dark" role="alert">{error}</p>}
        <Link className="mt-4 inline-block underline" to="/profile" replace>Перейти в профиль</Link>
      </section>
    </main>
  )
}
