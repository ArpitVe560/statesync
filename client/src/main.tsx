import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/jetbrains-mono'
import { createRoot } from 'react-dom/client'
import App from './App'
import { Safety } from './components/Safety'
import './index.css'
import { boot, firstSync, useApp } from './store/app'
import { recover } from './store/editor'
import { findResume } from './sync/resume'

// sessionStorage empties when the tab or browser closes, so this is true on a real "return"
const returning = !sessionStorage.getItem('statesync.live')

async function start() {
  await recover()
  await boot()
  const user = useApp.getState().user
  if (user) {
    sessionStorage.setItem('statesync.live', '1')
    if (returning && ['/', '/app'].includes(location.pathname)) {
      await firstSync() // learn about newer work on other devices, if reachable
      if (await findResume(user.id)) history.replaceState(null, '', '/recovery')
    }
  }
  createRoot(document.getElementById('root')!).render(
    <Safety>
      <App />
    </Safety>,
  )
}

start().catch((e) => {
  console.error(e)
  document.getElementById('root')!.textContent = `StateSync could not start: ${e.message}. Check that your browser allows site storage.`
})

if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')
