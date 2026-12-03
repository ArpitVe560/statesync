import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { Shell } from './components/Shell'
import { buttonClass, Empty, Toasts } from './components/ui'
import Auth from './pages/Auth'
import Conflicts from './pages/Conflicts'
import Dashboard from './pages/Dashboard'
import Editor from './pages/Editor'
import Landing from './pages/Landing'
import Recovery from './pages/Recovery'
import Resolve from './pages/Resolve'
import Settings from './pages/Settings'
import { useApp } from './store/app'

function Private() {
  const user = useApp((s) => s.user)
  const { pathname } = useLocation()
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: pathname }} />
}

const NotFound = () => (
  <div className="mx-auto max-w-md p-8">
    <Empty title="Page not found" action={<Link to="/" className={buttonClass('primary')}>Go home</Link>} />
  </div>
)

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Auth key="login" mode="login" />} />
        <Route path="/register" element={<Auth key="register" mode="register" />} />
        <Route element={<Private />}>
          <Route element={<Shell />}>
            <Route path="/app" element={<Dashboard />} />
            <Route path="/conflicts" element={<Conflicts />} />
            <Route path="/conflicts/:id" element={<Resolve />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
          <Route path="/recovery" element={<Recovery />} />
          <Route path="/w/:id" element={<Editor />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
      <Toasts />
    </BrowserRouter>
  )
}
