import { render } from 'preact'
import { App } from './App'
import { init } from './state'
import { requestPersistence } from './data/store'
import './styles.css'

init().then(() => {
  render(<App />, document.getElementById('app')!)
  requestPersistence()
})
