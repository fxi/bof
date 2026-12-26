// Imported only by the benchmark Vite build. Observe the normal desktop adapter
// and the actual preview <img>, including the existing workers and prefetcher.
import { desktop } from '../../desktop/adapter'

const { startup, index, reader } = desktop
const now = () => performance.now()
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const done = Promise.withResolvers()
const preview = Promise.withResolvers()
let start, scanStart, scanMs, metadataMs, nextImage
let count = 0
let parsed = 0
let failed = false

function checkMetadata() {
  if (scanMs !== undefined && parsed === count) {
    metadataMs = now() - scanStart
    done.resolve()
  }
}

desktop.startup = () => {
  start = now()
  return startup()
}
desktop.folder = async () => null
desktop.transfer = async () => {
  throw Error('Transfers are disabled during benchmarking')
}
desktop.index = (source, receive) => {
  scanStart = now()
  return index(source, (batch) => {
    count += batch.length
    if (!batch.length) {
      scanMs = now() - scanStart
      checkMetadata()
    }
    receive(batch)
  })
}
desktop.reader = () => {
  const original = reader()
  return {
    close: original.close,
    async run(row) {
      try {
        return await original.run(row)
      } catch (err) {
        failed = true
        throw err
      } finally {
        parsed++
        checkMetadata()
      }
    },
  }
}

document.addEventListener(
  'load',
  async ({ target }) => {
    if (!(target instanceof HTMLImageElement) || !target.matches('.viewer img')) return
    const url = target.src
    try {
      await target.decode()
    } catch {
      return // A metadata change can supersede an in-flight preview.
    }
    if (!target.isConnected || target.src !== url || !target.naturalWidth) return
    const decoded = now()
    preview.resolve(decoded - start)
    if (nextImage && target.alt !== nextImage.previous) nextImage.resolve(decoded)
  },
  true,
)

async function measure() {
  const firstMs = await preview.promise
  await done.promise
  if (failed) throw Error('Metadata read failed')
  const steps = []
  if (count === __SHOOT_SIZE__) {
    // Allow capture-date sorting to settle, then navigate at a fixed review pace.
    await pause(500)
    const range = document.querySelector('[aria-label="Photos in range / total"]')
    if (range?.textContent !== '[' + count + '/' + count + ']') throw Error('Use one capture day')
    for (let i = 1; i < count; i++) {
      await pause(__REVIEW_DELAY__)
      nextImage = Promise.withResolvers()
      nextImage.previous = document.querySelector('.viewer img').alt
      const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
      const sent = now()
      window.dispatchEvent(event)
      steps.push((await nextImage.promise) - sent)
      nextImage = null
    }
  }
  return { count, firstMs, scanMs, metadataMs, steps }
}

// Use the private run's existing SQLite connection as an output channel.
// Never send images, paths or timings over the network.
measure()
  .catch((err) => ({ error: err.message }))
  .then((result) => desktop.save([], [['benchmark-result', result]]))
