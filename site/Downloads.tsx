import { ArrowDownToLine, ArrowUpRight, ChevronDown } from 'lucide-react'
import platforms from './platforms.json'

type Release = {
  tag: string
  url: string
  preview: boolean
  assets: Record<string, { url: string; bytes: number }>
}
export const repo = 'https://github.com/fxi/bof'
const release: Release | null = JSON.parse(import.meta.env.VITE_RELEASE || 'null')
export const hasDownloads = platforms.some(([, , name]) => release?.assets[name])

function MacHelp() {
  return (
    <details className="install-guide">
      <summary>
        Opening bof on macOS <ChevronDown />
      </summary>
      <p>
        This preview has no Apple Developer ID signature or notarization. Only proceed if you trust the
        source.
      </p>
      <ol>
        <li>
          Download the DMG for your Mac. In Terminal, run <code>shasum -a 256 </code> followed by the
          path to the DMG. You can drag the file into Terminal to fill in the path. Compare the result
          with the matching filename in{' '}
          <a href={release?.assets.SHA256SUMS?.url ?? release?.url}>SHA256SUMS</a>. Stop if they differ.
        </li>
        <li>Open the DMG, drag bof into Applications, then try opening bof.</li>
        <li>
          If macOS says it cannot verify the developer, open{' '}
          <strong>System Settings → Privacy &amp; Security</strong>. Find bof under Security and choose{' '}
          <strong>Open Anyway</strong>.
        </li>
      </ol>
      <p>
        Stop if macOS says the app is damaged or will harm your Mac.{' '}
        <a href="https://support.apple.com/en-us/102445">
          Read Apple’s guidance <ArrowUpRight />
        </a>
      </p>
    </details>
  )
}

export function Downloads() {
  return (
    <section id="download" aria-labelledby="get-bof">
      <div className="release">
        <h2 id="get-bof">Get bof</h2>
        {release && (
          <span className="version">
            {release.tag} · {release.preview ? 'Public preview' : 'Stable release'}
          </span>
        )}
        <p>
          {!hasDownloads
            ? 'You can build bof from source while installers are unavailable.'
            : release?.preview
              ? 'Unsigned test builds. Back up your photos and try Copy before using Move.'
              : 'Check the release notes for installation instructions.'}
        </p>
        <div className="release-links">
          {release && (
            <a href={release.url}>
              Release notes <ArrowUpRight />
            </a>
          )}
          {release?.assets.SHA256SUMS && (
            <a href={release.assets.SHA256SUMS.url}>
              SHA-256 checksums <ArrowDownToLine />
            </a>
          )}
          {!hasDownloads && (
            <a href={repo + '#build-from-source'}>
              Build from source <ArrowUpRight />
            </a>
          )}
        </div>
      </div>
      <div className="platforms">
        {platforms.map(([os, arch, name]) => {
          const file = release?.assets[name]
          return (
            <div className="platform" key={name}>
              <strong>{os}</strong>
              <span>{arch}</span>
              {file ? (
                <>
                  <span className="size">{(file.bytes / 1e6).toFixed(1)} MB</span>
                  <a href={file.url} aria-label={'Download for ' + os + ' ' + arch}>
                    Download <ArrowDownToLine />
                  </a>
                </>
              ) : (
                <span className="unavailable">Unavailable</span>
              )}
            </div>
          )
        })}
        {release?.preview &&
          platforms.some(([os, , name]) => os === 'macOS' && release.assets[name]) && <MacHelp />}
      </div>
    </section>
  )
}
