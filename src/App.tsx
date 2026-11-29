import { Component, lazy, Suspense, useLayoutEffect, type ReactNode } from 'react'
import { MotionConfig } from 'framer-motion'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import Learn from './pages/Learn'
import { useApp } from './lib/store'
import { ThemeSwitcher } from './components/ThemeSwitcher'

const Welcome = lazy(() => import('./pages/Welcome'))
const Practice = lazy(() => import('./pages/Practice'))
const Handwriting = lazy(() => import('./pages/Handwriting'))
const Pronunciation = lazy(() => import('./pages/Pronunciation'))
const Dialogues = lazy(() => import('./pages/Dialogues'))
const Reader = lazy(() => import('./pages/Reader'))
const Characters = lazy(() => import('./pages/Characters'))
const Tones = lazy(() => import('./pages/Tones'))
const Exam = lazy(() => import('./pages/Exam'))
const League = lazy(() => import('./pages/League'))
const Profile = lazy(() => import('./pages/Profile'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const Stats = lazy(() => import('./pages/Stats'))
const LessonRoute = lazy(() => import('./pages/Lesson').then((m) => ({ default: m.LessonRoute })))
const PracticeRoute = lazy(() => import('./pages/Lesson').then((m) => ({ default: m.PracticeRoute })))

function Loader() {
  return (
    <div className="grid min-h-dvh place-items-center bg-paper">
      <span className="animate-pulse font-brush text-6xl text-red">学</span>
    </div>
  )
}

class RouteErrorBoundary extends Component<{ children: ReactNode; route: string }, { failed: boolean; route: string }> {
  state = { failed: false, route: this.props.route }

  static getDerivedStateFromProps({ route }: { route: string }, state: { route: string }) {
    return route === state.route ? null : { failed: false, route }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="layout-page layout-focus layout-standalone">
        <h1 className="page-title">Не удалось открыть страницу</h1>
        <p className="mt-4 text-ink-soft">Если ты без интернета, попробуй снова после подключения.</p>
        <button type="button" className="layout-back mt-4 font-bold text-red" onClick={() => window.location.reload()}>
          Перезагрузить страницу
        </button>
      </main>
    )
  }
}

function AppContent() {
  const { key } = useLocation()
  return (
    <RouteErrorBoundary route={key}>
      <AppRoutes />
    </RouteErrorBoundary>
  )
}

function AppRoutes() {
  const { pathname, hash } = useLocation()
  const navigationType = useNavigationType()
  const onboarded = useApp((s) => s.onboarded)

  useLayoutEffect(() => {
    if (navigationType !== 'POP' && !hash) window.scrollTo(0, 0)
  }, [pathname, hash, navigationType])

  return (
    <Suspense fallback={<Loader />}>
      <Routes>
        <Route path="/" element={onboarded ? <Navigate to="/learn" replace /> : <Welcome />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route element={onboarded ? <Outlet /> : <Navigate to="/" replace />}>
          <Route path="/lesson/:id" element={<LessonRoute />} />
          <Route path="/practice/:mode" element={<PracticeRoute />} />
          <Route path="/practice/handwriting" element={<Handwriting />} />
          <Route path="/practice/pronunciation" element={<Pronunciation />} />
          <Route path="/practice/dialogues" element={<Dialogues />} />
          <Route path="/practice/reader/:id?" element={<Reader />} />
          <Route element={<AppShell />}>
            <Route path="/learn" element={<Learn />} />
            <Route path="/practice" element={<Practice />} />
            <Route path="/characters" element={<Characters />} />
            <Route path="/tones" element={<Tones />} />
            <Route path="/exam" element={<Exam />} />
            <Route path="/league" element={<League />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/stats" element={<Stats />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <ThemeSwitcher />
        <AppContent />
      </BrowserRouter>
    </MotionConfig>
  )
}
