import exifr from 'exifr'
import { localTime } from '../ui/model'

async function metadata(bytes: ArrayBuffer) {
  const d = await exifr.parse(bytes, {
    pick: ['DateTimeOriginal', 'Model', 'ISO', 'FocalLength', 'FNumber', 'ExposureTime'],
  })
  const date = d?.DateTimeOriginal
  return {
    taken: date instanceof Date && Number.isFinite(+date) ? localTime(+date) : '',
    model: d?.Model,
    iso: d?.ISO,
    focal: d?.FocalLength,
    aperture: d?.FNumber,
    shutter: d?.ExposureTime,
  }
}

// RAW thumbnails may have no EXIF of their own. Ordinary JPEGs are
// automatically oriented by the platform decoder.
async function resize(bytes: ArrayBuffer, edge: number, orientation: number) {
  const blob = new Blob([bytes])
  const bitmap = await createImageBitmap(blob)
  try {
    const scale = edge ? Math.min(1, edge / Math.max(bitmap.width, bitmap.height)) : 1
    const w = Math.max(1, Math.round(bitmap.width * scale))
    const h = Math.max(1, Math.round(bitmap.height * scale))
    const swap = orientation === 6 || orientation === 8
    const canvas = new OffscreenCanvas(swap ? h : w, swap ? w : h)
    const ctx = canvas.getContext('2d')!
    ctx.translate(canvas.width / 2, canvas.height / 2)
    ctx.rotate(
      orientation === 6
        ? Math.PI / 2
        : orientation === 8
          ? -Math.PI / 2
          : orientation === 3
            ? Math.PI
            : 0,
    )
    ctx.drawImage(bitmap, -w / 2, -h / 2, w, h)
    return await canvas.convertToBlob({ type: 'image/jpeg', quality: edge ? 0.88 : 0.97 })
  } finally {
    bitmap.close()
  }
}
const scope = self as unknown as DedicatedWorkerGlobalScope
scope.onmessage = async ({ data: { bytes, edge, orientation } }) => {
  try {
    const result = edge === -1 ? await metadata(bytes) : await resize(bytes, edge, orientation)
    scope.postMessage({ result })
  } catch (e) {
    scope.postMessage({ error: String(e) })
  }
}
