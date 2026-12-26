// Resolve URLs while building Pages. A draft-only repository has no latest release.
const url = 'https://api.github.com/repos/' + process.env.GITHUB_REPOSITORY + '/releases/latest'
const response = await fetch(url, {
  headers: { Authorization: 'Bearer ' + process.env.GITHUB_TOKEN },
})
if (!response.ok && response.status !== 404)
  throw Error('Release lookup failed with HTTP ' + response.status)
const release = response.ok ? await response.json() : null
const assets = !release || release.draft || release.prerelease ? [] : release.assets
console.log(
  'VITE_DOWNLOADS=' +
    JSON.stringify(
      Object.fromEntries(
        assets
          .filter((file) => file.state === 'uploaded' && file.size > 0)
          .map((file) => [file.name, file.browser_download_url]),
      ),
    ),
)
