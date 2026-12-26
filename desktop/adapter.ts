import { Channel, invoke } from '@tauri-apps/api/core'
import type { DesktopAdapter } from '../ui/adapter'
import type { Shot } from '../ui/model'
import { metadataReader, photo } from './media'

export const desktop: DesktopAdapter = {
  startup: () => invoke('startup'),
  folder: (write) => invoke('folder', { write }),
  transfer(token, ids, moveFiles, report) {
    return invoke('transfer', { token, ids, moveFiles, progress: new Channel<number>(report) })
  },
  index: ({ token }, receive) => invoke('index', { token, onBatch: new Channel<Shot[]>(receive) }),
  save: (picks, metadata) => invoke('save', { picks, metadata }),
  reader: metadataReader,
  photo,
}
