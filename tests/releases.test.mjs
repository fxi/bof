import test from 'node:test'
import assert from 'node:assert/strict'
import { selectRelease } from '../scripts/downloads.mjs'

const file = 'bof-macos-arm64.dmg'
const uploaded = {
  name: file,
  size: 123,
  state: 'uploaded',
  browser_download_url: 'https://example.org/bof.dmg',
}
const preview = {
  tag_name: 'v0.3.0',
  published_at: '2026-12-26T10:00:00Z',
  draft: false,
  prerelease: true,
  html_url: 'https://example.org/tag/v0.3.0',
  assets: [
    uploaded,
    { ...uploaded, name: 'SHA256SUMS', browser_download_url: 'https://example.org/SHA256SUMS' },
  ],
}

test('empty and draft-only repositories show no release', () => {
  assert.equal(selectRelease([]), null)
  assert.equal(
    selectRelease([
      { ...preview, draft: true },
      { ...preview, published_at: null },
    ]),
    null,
  )
})
test('the newest public preview includes sizes, checksums and the specific release page', () => {
  const chosen = selectRelease([
    { ...preview, tag_name: 'v0.2.0', published_at: '2026-01-01T00:00:00Z' },
    preview,
  ])
  assert.equal(chosen.tag, preview.tag_name)
  assert.equal(chosen.url, preview.html_url)
  assert.equal(chosen.preview, true)
  assert.deepEqual(chosen.assets[file], { url: uploaded.browser_download_url, bytes: 123 })
  assert.ok(chosen.assets.SHA256SUMS)
})
test('most recently published stable release takes priority over previews', () => {
  const stable = {
    ...preview,
    tag_name: 'v0.2.0',
    prerelease: false,
    published_at: '2026-02-01T00:00:00Z',
  }
  assert.equal(
    selectRelease([
      preview,
      stable,
      { ...stable, tag_name: 'v0.1.0', published_at: '2026-01-01T00:00:00Z' },
    ]).tag,
    'v0.2.0',
  )
})
test('partial releases omit incomplete assets and never mix versions', () => {
  const partial = {
    ...preview,
    tag_name: 'v0.4.0',
    published_at: '2026-12-27T00:00:00Z',
    assets: [
      { ...uploaded, state: 'new' },
      { ...uploaded, size: 0 },
      { ...uploaded, name: 'test.bin' },
      { ...uploaded, name: 'bof-windows-x64.exe' },
    ],
  }
  assert.deepEqual(Object.keys(selectRelease([preview, partial]).assets), ['bof-windows-x64.exe'])
})
