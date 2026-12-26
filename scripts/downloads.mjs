// Resolve one public version at build time. No GitHub calls from the browser.
import platforms from '../site/platforms.json' with { type: 'json' }

const files = new Set([...platforms.map(([, , name]) => name), 'SHA256SUMS'])

export function selectRelease(releases) {
  const published = releases
    .filter((r) => !r.draft && r.published_at)
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at))
  const release = published.find((r) => !r.prerelease) ?? published[0]
  if (!release) return null
  const assets = Object.fromEntries(
    release.assets
      .filter((file) => files.has(file.name) && file.state === 'uploaded' && file.size > 0)
      .map((file) => [file.name, { url: file.browser_download_url, bytes: file.size }]),
  )
  return { tag: release.tag_name, url: release.html_url, preview: release.prerelease, assets }
}

async function loadReleases() {
  const repo = process.env.GITHUB_REPOSITORY || 'fxi/bof'
  const token = process.env.GITHUB_TOKEN
  const releases = []
  for (let page = 1; ; page++) {
    const response = await fetch(
      'https://api.github.com/repos/' + repo + '/releases?per_page=100&page=' + page,
      {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
      },
    )
    if (!response.ok) throw Error('Release lookup failed with HTTP ' + response.status)
    const batch = await response.json()
    releases.push(...batch)
    if (batch.length < 100) return releases
  }
}

if (import.meta.main) console.log('VITE_RELEASE=' + JSON.stringify(selectRelease(await loadReleases())))
