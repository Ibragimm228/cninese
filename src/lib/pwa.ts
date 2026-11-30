type InstallPrompt = Event & { prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }> }

let installPrompt: InstallPrompt | undefined
const events = new EventTarget()
const REMINDER = 'moli-reminder'
const LAST_REMINDER = 'moli-last-reminder'

export function pwaSubscribe(listener: () => void) {
  events.addEventListener('change', listener)
  return () => events.removeEventListener('change', listener)
}

export const canInstall = () => !!installPrompt
export const canRemind = () => 'Notification' in window && 'serviceWorker' in navigator && import.meta.env.PROD
export const reminderTime = () => localStorage.getItem(REMINDER) ?? ''

export async function installApp() {
  const prompt = installPrompt
  installPrompt = undefined
  events.dispatchEvent(new Event('change'))
  await prompt?.prompt()
}

export async function saveReminder(time: string) {
  if (time && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !canRemind() || await Notification.requestPermission() !== 'granted')) return false
  if (time) localStorage.setItem(REMINDER, time)
  else localStorage.removeItem(REMINDER)
  events.dispatchEvent(new Event('change'))
  return true
}

export function reminderDue(now: Date, time: string, last: string | null) {
  return !!time && last !== now.toDateString() && now.toTimeString().slice(0, 5) === time
}

export function startPwa() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    installPrompt = event as InstallPrompt
    events.dispatchEvent(new Event('change'))
  })
  window.addEventListener('appinstalled', () => {
    installPrompt = undefined
    events.dispatchEvent(new Event('change'))
  })
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const registration = navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
  void registration.catch(() => {})
  async function remind() {
    const now = new Date()
    if (!canRemind() || Notification.permission !== 'granted' || !reminderDue(now, reminderTime(), localStorage.getItem(LAST_REMINDER))) return
    localStorage.setItem(LAST_REMINDER, now.toDateString())
    try {
      const worker = await registration
      await worker.showNotification('Время практики Mòlì', { body: 'Пять минут китайского — открой следующий урок.', icon: '/app-icon-192.png', tag: 'moli-daily' })
    } catch {
      localStorage.removeItem(LAST_REMINDER)
    }
  }
  window.setInterval(() => void remind(), 15_000)
  document.addEventListener('visibilitychange', () => void remind())
  void remind()
}
