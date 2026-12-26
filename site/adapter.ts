import type { CatalogAdapter } from '../ui/adapter'
import type { Shot } from '../ui/model'
import photos from './photos.json'

export const sample = { name: 'Wildlife', token: 1 }
const shots: Shot[] = photos.map(({ name, ...meta }, i) => ({
  id: i + 1,
  key: name,
  path: name,
  files: [i + 1],
  mtime: i,
  raw: false,
  jpeg: null,
  picked: false,
  meta,
}))

export const demo: CatalogAdapter = {
  async index(_, receive) {
    receive(shots)
    receive([])
  },
  // Selection lives in the shared workspace until reset. The manifest already has EXIF.
  async save() {},
  reader: () => ({ run: async (row) => row.meta ?? {}, close() {} }),
  photo(row, edge, receive) {
    receive(import.meta.env.BASE_URL + 'photos/' + (edge === 384 ? 'thumbs/' : '') + row.path)
    return () => {}
  },
}
