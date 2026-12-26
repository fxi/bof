import type { CatalogAdapter } from './adapter'
import { useEffect, useRef, useState } from 'react'
import { chronological, photo, type Folder, type Meta, type Photo, type Shot } from './model'

type Picks = [string, boolean][]
type Metadata = [string, Meta][]
let writing = Promise.resolve()
// Serialize decisions, including a rapid pick → undo, across folder changes.
function save(
  adapter: CatalogAdapter,
  picks: Picks,
  metadata: Metadata,
  error: (message: string) => void,
) {
  writing = writing
    .then(() => adapter.save(picks, metadata))
    .catch((e) => error('Cannot save selection or dates. ' + String(e)))
  return writing
}

export function useCatalog(
  adapter: CatalogAdapter,
  source: Folder | null,
  error: (message: string) => void,
) {
  const [rows, setRows] = useState<Photo[]>([])
  const [picks, setPicks] = useState<Set<number>>(new Set())
  const [scanning, setScanning] = useState(!!source)
  const [remaining, setRemaining] = useState(0)
  const history = useRef<{ id: number; key: string; picked: boolean }[]>([])
  function choose(row: Photo, picked: boolean) {
    if (picks.has(row.id) === picked) return
    history.current.push({ id: row.id, key: row.key, picked: !picked })
    change(row.id, row.key, picked)
  }
  function change(id: number, key: string, picked: boolean) {
    setPicks((current) => {
      const next = new Set(current)
      if (picked) next.add(id)
      else next.delete(id)
      return next
    })
    void save(adapter, [[key, picked]], [], error)
  }
  function undo() {
    const last = history.current.pop()
    if (last) change(last.id, last.key, last.picked)
  }
  useEffect(() => {
    if (!source) return
    let closed = false,
      ended = false,
      timer: number | undefined
    const catalog: Photo[] = []
    const pending: number[] = []
    const readers = [adapter.reader(), adapter.reader()]
    const free = new Set(readers)
    let cursor = 0
    let metadata: Metadata = []
    function publish() {
      clearTimeout(timer)
      timer = undefined
      setRows(catalog.slice().sort(chronological))
      setScanning(!ended)
      setRemaining(pending.length - cursor + readers.length - free.size)
      if (metadata.length) {
        void save(adapter, [], metadata, error)
        metadata = []
      }
    }
    function schedule() {
      if (ended && cursor === pending.length && free.size === readers.length) publish()
      else timer ??= window.setTimeout(publish, 180)
    }
    function pump() {
      while (free.size && cursor < pending.length && !closed) {
        const reader = free.values().next().value!
        free.delete(reader)
        const i = pending[cursor++]
        const row = catalog[i]
        reader
          .run(row)
          .then((meta) => {
            if (closed) return
            catalog[i] = photo({ ...row, meta })
            metadata.push([row.key, meta])
          })
          .catch(() => {
            // Keep the file's local date. Retry transient card errors on reopen.
          })
          .finally(() => {
            free.add(reader)
            if (closed) return
            pump()
            schedule()
          })
      }
    }
    const onBatch = (batch: Shot[]) => {
      if (closed) return
      const first = !catalog.length
      ended = !batch.length
      const restored: number[] = []
      for (const row of batch) {
        if (row.picked) restored.push(row.id)
        if (!row.meta) pending.push(catalog.length)
        catalog.push(photo(row))
      }
      if (restored.length) setPicks((existing) => new Set([...existing, ...restored]))
      pump()
      if (first || ended) publish()
      else schedule()
    }
    void writing
      .then(() => {
        if (!closed) return adapter.index(source, onBatch)
      })
      .catch((e) => {
        if (closed) return
        ended = true
        publish()
        error(String(e))
      })
    return () => {
      closed = true
      readers.forEach((r) => r.close())
      clearTimeout(timer)
      if (metadata.length) void save(adapter, [], metadata, error)
    }
  }, [adapter, source, error])
  return { rows, picks, choose, undo, scanning, remaining }
}
