import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDownWideNarrow,
  ArrowUpWideNarrow,
  Calendar,
  ChevronDown,
  CircleHelp,
  FolderClosed,
  X,
} from 'lucide-react'
import type { CatalogAdapter } from './adapter'
import { Gallery, Preview } from './Gallery'
import { useCatalog } from './catalog'
import { Media, useNext } from './media'
import { dateRange, details, type Folder, type Photo, type Rail } from './model'
import './style.css'

const lengths = [1, 2, 7, 30, 0]
const shortcuts = [
  ['↓  ↑', 'Next / previous photo'],
  ['→', 'Select and advance'],
  ['←', 'Remove from selection'],
  ['Enter · double-click thumbnail', 'Toggle selection'],
  ['Tab', 'Switch galleries'],
  ['⌘ Z · Ctrl Z', 'Undo selection change'],
  ['Scroll · double-click preview', 'Zoom at pointer · drag to pan'],
  ['F · Esc', 'Expand preview · return to fit'],
  ['⌘ O · Ctrl O', 'Choose source folder'],
  ['?', 'Help'],
]
function Help({ close, demo }: { close: () => void; demo: boolean }) {
  return (
    <dialog
      aria-label="Help"
      ref={(node) => {
        if (node && !node.open) node.showModal()
      }}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
        <h2>Help</h2>
        <dl>
          {shortcuts
            .filter(([key]) => !demo || (!key.includes('Ctrl O') && key !== 'Tab'))
            .map(([key, label]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{label}</dd>
              </div>
            ))}
        </dl>
        <p>
          Dates use capture time when available, otherwise file time. A range ends on the chosen date.
        </p>
        {demo ? (
          <p>
            Try the sample photos with the arrow keys. Review your selection to see how a desktop
            transfer works. Reset clears all picks.
          </p>
        ) : (
          <p>
            Copy and Move include every photo in Selected, across all dates, with paired images and
            sidecars. Existing files are never replaced. Move removes originals from Source after
            confirmation.
          </p>
        )}
      </div>
    </dialog>
  )
}

export type Controls = {
  selected: Photo[]
  current?: Photo
  visible: number
  total: number
  position: number
  count: number
  disabled: boolean
  status: string
  resetRail(): void
  step(delta: number): void
  toggle(): void
  undo(): void
  picked: boolean
}
type Props = {
  adapter: CatalogAdapter
  source: Folder | null
  busy?: boolean
  moved?: Set<number>
  chooseSource?: () => void
  notify: (v: string) => void
  locations?: (controls: Controls) => ReactNode
  actions: (controls: Controls) => ReactNode
}
const none = new Set<number>()
export function Workspace({
  adapter,
  source,
  busy = false,
  moved = none,
  chooseSource,
  notify,
  locations,
  actions,
}: Props) {
  const demo = !chooseSource
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    if (!demo) return
    const query = window.matchMedia('(max-width: 760px)')
    const update = () => setCompact(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [demo])
  const root = useRef<HTMLDivElement>(null)
  const { rows, picks, choose, undo, scanning, remaining } = useCatalog(adapter, source, notify)
  const [manualDay, setDay] = useState('')
  const [duration, setDuration] = useState(1)
  const [latest, setLatest] = useState(true)
  const [rail, setRail] = useState<Rail>('Source')
  const [focus, focusOn] = useState<Partial<Record<Rail, number>>>({})
  const [expanded, expand] = useState(false)
  const [help, setHelp] = useState(false)

  const all = useMemo(() => rows.filter((row) => !moved.has(row.id)), [rows, moved])
  const days = useMemo(() => [...new Set(all.map((row) => row.time.slice(0, 10)))].reverse(), [all])
  const byId = useMemo(() => new Map(all.map((row) => [row.id, row])), [all])
  const selected = useMemo(
    () => Array.from(picks, (id) => byId.get(id)).filter((r): r is Photo => !!r),
    [picks, byId],
  )
  const focused = focus.Source && byId.get(focus.Source)
  const day =
    manualDay && days.includes(manualDay)
      ? manualDay
      : focused && duration === 1
        ? focused.time.slice(0, 10)
        : days[0] || ''
  const visible = useMemo(() => {
    const list = dateRange(all, day, duration)
    return latest ? list.slice().reverse() : list
  }, [all, day, duration, latest])
  const active = rail === 'Selected' && selected.length ? 'Selected' : 'Source'
  const list = active === 'Selected' ? selected : visible
  const index = Math.max(
    0,
    list.findIndex((r) => r.id === focus[active]),
  )
  const current = list[index]
  useNext(adapter, list[index + 1])
  function show(side: Rail, id: number) {
    setRail(side)
    focusOn((prev) => ({ ...prev, [side]: id }))
  }
  function step(delta: number) {
    const row = list[Math.max(0, Math.min(index + delta, list.length - 1))]
    if (row) show(active, row.id)
  }
  function mark(row: Photo, pick: boolean, side: Rail) {
    if (busy || moved.has(row.id)) return
    choose(row, pick)
    if (!pick && side === 'Selected') {
      const i = selected.indexOf(row)
      const other = selected[i + 1] || selected[i - 1]
      if (other) show('Selected', other.id)
      else setRail('Source')
    }
  }
  function filter(day: string, n: number) {
    setDay(day)
    setDuration(n)
    setRail('Source')
    focusOn((prev) => ({ ...prev, Source: undefined }))
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (help || e.altKey) return
      if (
        demo &&
        (!(e.target instanceof Element) ||
          !root.current?.contains(e.target) ||
          e.target.closest('dialog'))
      )
        return
      if (
        demo &&
        e.key === 'Enter' &&
        e.target instanceof HTMLButtonElement &&
        !e.target.closest('.rail')
      )
        return
      if (e.target instanceof HTMLSelectElement) {
        if (e.key === 'Escape') e.target.blur()
        return
      }
      const k = e.key.toLowerCase()
      if (e.ctrlKey || e.metaKey) {
        if (k === 'z' && !busy) undo()
        else if (k === 'o' && chooseSource) chooseSource()
        else return
      } else if (k === '?') setHelp(true)
      else if (k === 'escape') {
        expand(false)
        notify('')
      } else if (!current) return
      else if (k === 'arrowdown' || k === 'arrowup') step(k === 'arrowdown' ? 1 : -1)
      else if (k === 'arrowright' && !busy) {
        mark(current, true, active)
        step(1)
      } else if (k === 'arrowleft') mark(current, false, active)
      else if (k === 'enter') mark(current, !picks.has(current.id), active)
      else if (k === 'tab' && !demo && selected.length)
        setRail(active === 'Source' ? 'Selected' : 'Source')
      else if (k === 'f') {
        if (demo) root.current?.focus({ preventScroll: true })
        expand((v) => !v)
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const status = scanning ? 'Scanning…' : remaining ? 'Reading dates · ' + remaining : ''
  const controls: Controls = {
    selected,
    current,
    visible: visible.length,
    total: all.length,
    position: index + 1,
    count: list.length,
    disabled: busy || scanning || !selected.length,
    status,
    resetRail: () => setRail('Source'),
    step,
    undo,
    picked: !!current && picks.has(current.id),
    toggle: () => {
      if (current) mark(current, !picks.has(current.id), active)
    },
  }
  const gallery = (side: Rail, photos: Photo[]) => (
    <Gallery
      rail={side}
      demo={demo}
      compact={compact}
      rows={photos}
      picks={picks}
      current={active === side ? current?.id : undefined}
      locked={busy}
      show={show}
      toggle={(row) => mark(row, !picks.has(row.id), side)}
    />
  )
  return (
    <Media.Provider value={adapter}>
      <div
        className={'culling' + (expanded && current ? ' expanded' : '')}
        ref={root}
        tabIndex={demo ? 0 : undefined}
        role="region"
        aria-label="Photo culling"
        onClick={(e) => {
          if (demo && e.target instanceof Element && e.target.closest('.rail,.viewer'))
            root.current?.focus({ preventScroll: true })
        }}
        onPointerDown={(e) => {
          if (demo && e.target instanceof Element && !e.target.closest('button,select,dialog'))
            root.current?.focus({ preventScroll: true })
        }}
      >
        <div className="workspace">
          {gallery('Source', visible)}
          <section className="center" aria-label="Preview">
            <h2>
              Preview
              {demo && (
                <span className="position">
                  {controls.position} / {controls.count}
                </span>
              )}
            </h2>
            {current ? (
              <Preview demo={demo} key={current.id} row={current} />
            ) : (
              <div className="empty">
                {!source && !busy ? (
                  <button onClick={chooseSource}>
                    <FolderClosed />
                    Open source folder
                  </button>
                ) : source && !scanning ? (
                  'No photos in this folder'
                ) : null}
              </div>
            )}
          </section>
          {gallery('Selected', selected)}
        </div>

        <footer>
          {locations?.(controls)}
          <div className="controls">
            <div className="filters">
              <label>
                <Calendar />
                {duration ? day || 'Date' : 'All dates'}
                <ChevronDown />
                <select
                  aria-label="Capture date"
                  disabled={!days.length}
                  value={duration ? day : ''}
                  onChange={(e) => {
                    filter(e.target.value, duration || 1)
                    if (demo) root.current?.focus({ preventScroll: true })
                    else e.target.blur()
                  }}
                >
                  {!duration && (
                    <option disabled value="">
                      All dates
                    </option>
                  )}
                  {days.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </label>
              <label>
                {duration ? duration + (duration === 1 ? ' day' : ' days') : 'All days'}
                <ChevronDown />
                <select
                  aria-label="Date range"
                  value={duration}
                  onChange={(e) => {
                    filter(day, +e.target.value)
                    if (demo) root.current?.focus({ preventScroll: true })
                    else e.target.blur()
                  }}
                >
                  {lengths.map((n) => (
                    <option key={n} value={n}>
                      {n ? n + (n === 1 ? ' day' : ' days') : 'All days'}
                    </option>
                  ))}
                </select>
              </label>
              <button
                onClick={() => {
                  setLatest(!latest)
                  focusOn({})
                  setRail('Source')
                }}
              >
                {latest ? 'Latest first' : 'Oldest first'}
                {latest ? <ArrowDownWideNarrow /> : <ArrowUpWideNarrow />}
              </button>
            </div>
            <div className="exif" title={current?.path}>
              {current && details(current).map((d, i) => <span key={i}>{d}</span>)}
            </div>
            <div className="actions">
              {actions(controls)}
              <button onClick={() => setHelp(true)}>
                <CircleHelp />
                Help
              </button>
            </div>
          </div>
        </footer>
        {help && <Help demo={demo} close={() => setHelp(false)} />}
      </div>
    </Media.Provider>
  )
}
