import { invoke } from '@tauri-apps/api/core'
import type { Edge, Listener } from '../ui/adapter'
import type { Shot, Meta } from '../ui/model'
import MediaWorker from './worker?worker&inline'

// A slot only ever has one job in flight. Keep the active preview independent
// from both the grid and EXIF reads, even on a cold, slow card.
class Slot {
  private worker?: Worker
  close() {
    this.worker?.terminate()
  }
  async run<T>(bytes: ArrayBuffer, edge: number, orientation = 1): Promise<T> {
    const worker = (this.worker ??= new MediaWorker())
    return new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data.result))
      worker.onerror = (e) => {
        worker.terminate()
        this.worker = undefined
        reject(Error(e.message))
      }
      worker.postMessage({ bytes, edge, orientation }, [bytes])
    })
  }
}
function read(id: number, op: string, edge = 0) {
  return invoke<ArrayBuffer>('read', { id, op, edge })
}
export function metadataReader() {
  const slot = new Slot()
  let closed = false
  async function run(row: Shot): Promise<Meta> {
    if (row.raw) {
      try {
        const bytes = await read(row.id, 'meta')
        return JSON.parse(new TextDecoder().decode(bytes))
      } catch (e) {
        if (!row.jpeg) throw e
      }
    }
    const bytes = await read(row.jpeg ?? row.id, 'header')
    if (closed) return {}
    return slot.run(bytes, -1)
  }
  return {
    run,
    close() {
      closed = true
      slot.close()
    },
  }
}

async function load(slot: Slot, row: Shot, edge: number) {
  let bytes: ArrayBuffer
  let orientation = 1
  if (row.raw) {
    bytes = await read(row.id, 'thumb', edge).catch(() => new ArrayBuffer(0))
    if (bytes.byteLength) orientation = row.meta?.orientation || 1
    else if (row.jpeg) bytes = await read(row.jpeg, 'file')
    else bytes = await read(row.id, 'fallback', edge)
  } else bytes = await read(row.id, 'file')
  if (!bytes.byteLength) throw Error('Empty image')
  // Only create a new JPEG when actually resizing or rotating it.
  if (edge !== 384 && orientation === 1) return new Blob([bytes])
  return slot.run<Blob>(bytes, edge === 384 ? edge : 0, orientation)
}

type Job = { key: string; row: Shot; edge: number; listeners: Set<(blob: Blob | null) => void> }
const cache = new Map<string, Blob>()
let size = 0
const limit = 96 * 1024 * 1024
function pool(n: number) {
  const available = Array.from({ length: n }, () => new Slot())
  const queued = new Set<Job>()
  const jobs = new Map<string, Job>()
  function pump() {
    while (available.length && queued.size) {
      const job = queued.values().next().value!
      queued.delete(job)
      const slot = available.pop()!
      load(slot, job.row, job.edge)
        .catch(() => null)
        .then((blob) => {
          if (blob && blob.size <= limit) {
            size += blob.size
            cache.set(job.key, blob)
            while (size > limit) {
              const first = cache.keys().next().value!
              size -= cache.get(first)!.size
              cache.delete(first)
            }
          }
          jobs.delete(job.key)
          job.listeners.forEach((done) => done(blob))
          available.push(slot)
          pump()
        })
    }
  }
  return (key: string, row: Shot, edge: number, done: (blob: Blob | null) => void) => {
    const hit = cache.get(key)
    if (hit) {
      cache.delete(key)
      cache.set(key, hit)
      done(hit)
      return
    }
    let job = jobs.get(key)
    if (!job) {
      job = { key, row, edge, listeners: new Set() }
      jobs.set(key, job)
      queued.add(job)
    }
    job.listeners.add(done)
    pump()
    return () => {
      job.listeners.delete(done)
      if (!job.listeners.size && queued.delete(job)) jobs.delete(key)
    }
  }
}
const thumb = pool(2)
const preview = pool(1)
const keyFor = (row: Shot, edge: number) => [row.id, edge, row.meta?.orientation || 1].join('/')
export function photo(row: Shot, edge: Edge, receive: Listener) {
  let url: string | null = null
  const cancel = (edge === 384 ? thumb : preview)(keyFor(row, edge), row, edge, (blob) => {
    url = blob ? URL.createObjectURL(blob) : null
    receive(url)
  })
  return () => {
    cancel?.()
    if (url) URL.revokeObjectURL(url)
  }
}
