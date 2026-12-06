import { render } from 'preact'
import { App } from './App'
import { init, syncNow } from './state'
import { requestPersistence } from './data/store'
import './styles.css'
import { registerSW } from 'virtual:pwa-register'

// Pick up new deploys right away: the new service worker takes over and the page reloads.
// Also check for an update whenever the app comes back to the foreground (Home Screen apps stay open).
const updateSW = registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update()
    })
  },
})
void updateSW

init().then(() => {
  render(<App />, document.getElementById('app')!)
  requestPersistence()
  // sync on open, and when the app goes to the background (at most once a minute)
  void syncNow()
  let last = Date.now()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && Date.now() - last > 60_000) {
      last = Date.now()
      void syncNow()
    }
  })
})
