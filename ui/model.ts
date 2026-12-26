export type Folder = { name: string; token: number }
export type Meta = {
  taken?: string
  model?: string
  iso?: number
  focal?: number
  aperture?: number
  shutter?: number
  orientation?: number
}
export type Shot = {
  key: string
  id: number
  path: string
  files: number[]
  mtime: number
  raw: boolean
  jpeg: number | null
  meta: Meta | null
  picked: boolean
}
export type Photo = Shot & { time: string }
export type Rail = 'Source' | 'Selected'

export function localTime(t: number) {
  const d = new Date(t)
  return new Date(t - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ')
}
export function photo(row: Shot): Photo {
  return { ...row, time: row.meta?.taken || localTime(row.mtime) }
}
const collator = new Intl.Collator(undefined, { numeric: true })
export function chronological(a: Photo, b: Photo) {
  return (
    (a.time < b.time ? -1 : a.time > b.time ? 1 : 0) ||
    a.mtime - b.mtime ||
    collator.compare(a.path, b.path)
  )
}
export function dateRange(rows: Photo[], day: string, duration: number) {
  if (!duration || !day) return rows
  const start = new Date(Date.parse(day) - 86400000 * (duration - 1)).toISOString().slice(0, 10)
  return rows.filter((row) => row.time >= start && row.time.slice(0, 10) <= day)
}
export function details(row: Photo) {
  const { model, focal, aperture, shutter, iso } = row.meta || {}
  return [
    model?.trim().replace(/^Canon /i, ''),
    focal && Math.round(focal * 10) / 10 + ' mm',
    aperture && 'f/' + Math.round(aperture * 10) / 10,
    shutter && (shutter < 0.5 ? '1/' + Math.round(1 / shutter) : +shutter.toFixed(2) + ' s'),
    iso && 'ISO ' + Math.round(iso),
    row.time.slice(11, 19),
  ].filter(Boolean)
}
