import { createContext, useContext, useEffect, useState } from 'react'
import type { CatalogAdapter, Edge } from './adapter'
import type { Shot } from './model'

export const Media = createContext<CatalogAdapter | null>(null)

export function usePhoto(row: Shot, edge: Edge | null) {
  const adapter = useContext(Media)!
  const key = [row.id, edge, row.meta?.orientation || 1].join('/')
  const [state, setState] = useState<{ key: string; url: string | null }>()
  useEffect(() => {
    if (edge === null) {
      setState(undefined)
      return
    }
    return adapter.photo(row, edge, (url) => setState({ key, url }))
  }, [adapter, key])
  return state?.key === key ? state.url : undefined
}

// Wait for navigation to settle before prefetching another camera preview.
export function useNext(adapter: CatalogAdapter, row: Shot | undefined) {
  useEffect(() => {
    if (!row?.raw) return
    let cancel: (() => void) | undefined
    const timer = setTimeout(() => {
      cancel = adapter.photo(row, 1440, () => {})
    }, 120)
    return () => {
      clearTimeout(timer)
      cancel?.()
    }
  }, [adapter, row?.id, row?.meta?.orientation])
}
