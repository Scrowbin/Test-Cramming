import { useEffect, useState } from 'preact/hooks'
import { Review } from './ui/Review'
import { Test } from './ui/Test'
import { Exam } from './ui/Exam'
import { Stats } from './ui/Stats'
import { Browse, ItemDetail } from './ui/Browse'
import { Add } from './ui/Add'
import { Settings } from './ui/Settings'
import { AnkiImport } from './ui/AnkiImport'
import { Flashcards } from './ui/Flashcards'
import { DeckEditor } from './ui/DeckEditor'

function useHash() {
  const [h, setH] = useState(location.hash.slice(2) || 'review')
  useEffect(() => {
    const f = () => {
      setH(location.hash.slice(2) || 'review')
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return h
}

const TABS = [
  { path: 'review', label: 'Review', icon: '⟳' },
  { path: 'test', label: 'Test', icon: '✎' },
  { path: 'anki', label: 'Anki', icon: '❐' },
  { path: 'stats', label: 'Stats', icon: '▤' },
  { path: 'browse', label: 'Browse', icon: '☰' },
  { path: 'add', label: 'Add', icon: '＋' },
]

export function App() {
  const route = useHash()
  const [head, arg, arg2] = route.split('/')
  let page
  switch (head) {
    case 'test':
      page = <Test key={route} />
      break
    case 'exam':
      page = <Exam />
      break
    case 'stats':
      page = <Stats />
      break
    case 'browse':
      page = <Browse />
      break
    case 'item':
      page = <ItemDetail id={decodeURIComponent(arg ?? '')} />
      break
    case 'add':
      page = <Add key={route} editId={arg} />
      break
    case 'settings':
      page = <Settings />
      break
    case 'anki':
      page =
        arg === 'import' ? <AnkiImport /> : arg === 'deck' ? <DeckEditor tag={decodeURIComponent(arg2 ?? '')} /> : <Flashcards />
      break
    default:
      page = <Review />
  }
  return (
    <>
      <header class="top">
        <span class="brand">JLPT Cram</span>
        <a href="#/settings" class="gear" aria-label="Settings">
          ⚙
        </a>
      </header>
      <main>{page}</main>
      <nav class="tabs">
        {TABS.map((t) => (
          <a href={`#/${t.path}`} class={head === t.path || (t.path === 'review' && !head) || (t.path === 'test' && head === 'exam') ? 'on' : ''}>
            <span class="icon">{t.icon}</span>
            <span>{t.label}</span>
          </a>
        ))}
      </nav>
    </>
  )
}
