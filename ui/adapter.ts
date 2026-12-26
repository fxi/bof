import type { Folder, Meta, Shot } from './model'

export type Reader = { run(row: Shot): Promise<Meta>; close(): void }
export type Edge = 384 | 1440 | 0
export type Listener = (url: string | null) => void
export interface CatalogAdapter {
  index(folder: Folder, receive: (batch: Shot[]) => void): Promise<void>
  save(picks: [string, boolean][], metadata: [string, Meta][]): Promise<void>
  reader(): Reader
  // The returned cleanup cancels pending work and releases any associated object URL.
  photo(row: Shot, edge: Edge, receive: Listener): () => void
}
export interface DesktopAdapter extends CatalogAdapter {
  startup(): Promise<Folder | null>
  folder(write: boolean): Promise<Folder | null>
  transfer(
    token: number,
    ids: number[],
    moveFiles: boolean,
    progress: (n: number) => void,
  ): Promise<void>
}
