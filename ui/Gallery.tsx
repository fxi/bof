import { useLayoutEffect, useRef, useState } from 'react'
import { Check, ImageOff, Plus, X } from 'lucide-react'
import { usePhoto } from './media'
import type { Photo, Rail } from './model'

function Thumbnail({ row }: { row: Photo }) {
  const url = usePhoto(row, 384)
  if (url === null) return <ImageOff />
  return url ? <img src={url} draggable={false} decoding="async" alt="" /> : null
}

type GalleryProps = {
  demo: boolean
  compact: boolean
  rail: Rail
  rows: Photo[]
  current?: number
  picks: Set<number>
  locked: boolean
  show: (rail: Rail, id: number) => void
  toggle: (row: Photo) => void
}
export function Gallery({
  demo,
  compact,
  rail,
  rows,
  current,
  picks,
  locked,
  show,
  toggle,
}: GalleryProps) {
  const scroll = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ width: 0, height: 0 })
  const [offset, setOffset] = useState(0)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setBox({ width: entry.contentRect.width, height: entry.contentRect.height }),
    )
    observer.observe(scroll.current!)
    return () => observer.disconnect()
  }, [])
  const columns = demo ? 2 : box.width < 178 ? 1 : 2
  const gap = Math.max(6, Math.round(box.width * 0.04))
  const width = (box.width - gap * (columns - 1)) / columns
  const height = Math.round(width / 1.7)
  const step = height + Math.round(gap * 0.85)
  const index = current ? rows.findIndex((row) => row.id === current) : -1
  useLayoutEffect(() => {
    const viewport = scroll.current!
    if (index < 0) return
    if (compact) {
      const tile = viewport.querySelectorAll<HTMLElement>('.tile')[index]
      if (tile) {
        if (tile.offsetLeft < viewport.scrollLeft) viewport.scrollLeft = tile.offsetLeft
        else if (tile.offsetLeft + tile.offsetWidth > viewport.scrollLeft + viewport.clientWidth)
          viewport.scrollLeft = tile.offsetLeft + tile.offsetWidth - viewport.clientWidth
      }
      return
    }
    const y = Math.floor(index / columns) * step
    if (y < viewport.scrollTop) viewport.scrollTop = y
    else if (y + height > viewport.scrollTop + box.height) viewport.scrollTop = y + height - box.height
  }, [index, current, columns, step, box.height, height, compact])
  const previousCount = useRef(rows.length)
  useLayoutEffect(() => {
    if (rail === 'Selected' && !current && rows.length > previousCount.current) {
      const viewport = scroll.current!
      if (compact) viewport.scrollLeft = viewport.scrollWidth
      else viewport.scrollTop = viewport.scrollHeight
    }
    previousCount.current = rows.length
  }, [rail, current, rows.length])
  const start = compact ? 0 : Math.max(0, Math.floor(offset / step) - 2) * columns
  const end = compact ? rows.length : (Math.ceil((offset + box.height) / step) + 2) * columns
  const source = rail === 'Source'
  return (
    <section className="rail" aria-label={rail}>
      <h2>
        {rail}
        {demo && <span className="position">{rows.length}</span>}
      </h2>
      {demo && !rows.length && (
        <div className="empty-selection">
          <span>Choose a frame</span>
          <span>
            with <kbd>→</kbd> or Select
          </span>
        </div>
      )}
      <div ref={scroll} className="scroll" onScroll={(e) => setOffset(e.currentTarget.scrollTop)}>
        <div
          className="grid"
          style={
            compact
              ? undefined
              : { height: Math.max(0, Math.ceil(rows.length / columns) * step - step + height) }
          }
        >
          {rows.slice(start, end).map((row, i) => {
            const picked = picks.has(row.id)
            const mark = () => {
              if (!locked) {
                show(rail, row.id)
                toggle(row)
              }
            }
            return (
              <div
                className="tile"
                key={row.id}
                style={
                  compact
                    ? undefined
                    : {
                        left: ((start + i) % columns) * (width + gap),
                        top: Math.floor((start + i) / columns) * step,
                        width,
                        height,
                      }
                }
              >
                <button
                  type="button"
                  className="photo"
                  aria-label={row.path}
                  aria-current={row.id === current}
                  title={row.path}
                  onClick={() => show(rail, row.id)}
                  onDoubleClick={mark}
                >
                  <Thumbnail row={row} />
                </button>
                <button
                  type="button"
                  disabled={locked}
                  className={'mark' + (source && picked ? ' picked' : '')}
                  aria-label={(picked ? 'Remove ' : 'Select ') + row.path}
                  onClick={mark}
                >
                  {picked ? source ? <Check /> : <X /> : <Plus />}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

const fit = { x: 0, y: 0, scale: 1 }
export function Preview({ row, demo }: { row: Photo; demo: boolean }) {
  const [failed, setFailed] = useState(false)
  const [view, setView] = useState(fit)
  const fitted = usePhoto(row, 1440)
  const full = usePhoto(row, view.scale > 1 && row.raw ? 0 : null)
  const url = full || fitted
  const el = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number } | undefined>(undefined)
  function zoom(scale: number, clientX: number, clientY: number) {
    const rect = el.current!.getBoundingClientRect()
    setView((old) => {
      scale = Math.max(1, Math.min(12, scale))
      const k = scale / old.scale
      return scale === 1
        ? fit
        : {
            scale,
            x: old.x * k + (1 - k) * (clientX - rect.left - rect.width / 2),
            y: old.y * k + (1 - k) * (clientY - rect.top - rect.height / 2),
          }
    })
  }
  useLayoutEffect(() => {
    const target = el.current!
    function wheel(e: WheelEvent) {
      if (demo && view.scale === 1 && !target.closest('.culling')?.contains(document.activeElement))
        return
      e.preventDefault()
      zoom(view.scale * Math.exp(-e.deltaY * (e.ctrlKey ? 0.02 : 0.002)), e.clientX, e.clientY)
    }
    function reset(e: KeyboardEvent) {
      if (e.key === 'Escape' && (!demo || target.closest('.culling')?.contains(document.activeElement)))
        setView(fit)
    }
    target.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', reset)
    return () => {
      target.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', reset)
    }
  }, [view.scale, demo])
  return (
    <div
      ref={el}
      className={view.scale > 1 ? 'viewer zoom' : 'viewer'}
      title={row.path}
      style={{ cursor: view.scale > 1 ? 'grab' : 'zoom-in' }}
      onDoubleClick={(e) => {
        const img = el.current!.querySelector('img')
        if (img)
          zoom(
            view.scale === 1
              ? Math.max(2, img.naturalWidth / img.clientWidth, img.naturalHeight / img.clientHeight)
              : 1,
            e.clientX,
            e.clientY,
          )
      }}
      onPointerDown={(e) => {
        if (view.scale === 1) return
        el.current!.setPointerCapture(e.pointerId)
        drag.current = { x: e.clientX - view.x, y: e.clientY - view.y }
      }}
      onPointerMove={(e) => {
        if (!drag.current) return
        const limit = (n: number, extent: number) => Math.min(extent, Math.max(-extent, n))
        setView({
          ...view,
          x: limit(e.clientX - drag.current.x, (el.current!.clientWidth * (view.scale - 1)) / 2),
          y: limit(e.clientY - drag.current.y, (el.current!.clientHeight * (view.scale - 1)) / 2),
        })
      }}
      onLostPointerCapture={() => {
        drag.current = undefined
      }}
    >
      {failed || url === null ? (
        <span>Preview unavailable · {row.path}</span>
      ) : (
        url && (
          <img
            draggable={false}
            decoding="async"
            alt={row.path}
            src={url}
            onError={() => setFailed(true)}
            style={{ transform: `translate(${view.x}px,${view.y}px) scale(${view.scale})` }}
          />
        )
      )}
    </div>
  )
}
