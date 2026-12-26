import { createRoot } from 'react-dom/client'
import { ArrowUpRight, ArrowDownToLine, Download, Github } from 'lucide-react'
import { Demo } from './Demo'
import './site.css'

const repo = 'https://github.com/fxi/bof'
const platforms = [
  ['macOS', 'Apple Silicon', 'bof-macos-arm64.dmg'],
  ['macOS', 'Intel', 'bof-macos-x64.dmg'],
  ['Windows', 'x64', 'bof-windows-x64.exe'],
  ['Linux', 'x64 · AppImage', 'bof-linux-x64.AppImage'],
  ['Linux', 'x64 · Debian', 'bof-linux-x64.deb'],
]
const downloads: Record<string, string> = JSON.parse(import.meta.env.VITE_DOWNLOADS || '{}')

const ready = platforms.some(([, , name]) => downloads[name])

function Downloads() {
  return (
    <section id="download" aria-labelledby="get-bof">
      <div>
        <h2 id="get-bof">Get bof</h2>
        <p>
          {ready
            ? 'Unsigned test builds. See the release notes for installation instructions.'
            : 'Desktop builds are in review. You can build from source in the meantime.'}
        </p>
        <a href={repo + (ready ? '/releases/latest' : '#build-from-source')}>
          {ready ? 'Release notes' : 'Build from source'} <ArrowUpRight />
        </a>
      </div>
      <div className="platforms">
        {platforms.map(([os, arch, name]) => {
          const url = downloads[name]
          return (
            <div className="platform" key={name}>
              <strong>{os}</strong>
              <span>{arch}</span>
              {url ? (
                <a href={url} aria-label={'Download for ' + os + ' ' + arch}>
                  Download <ArrowDownToLine />
                </a>
              ) : (
                <span>Coming soon</span>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

function App() {
  return (
    <>
      <header className="masthead">
        <div className="brand">
          <img src={import.meta.env.BASE_URL + 'bof.svg'} alt="" />
          bof
        </div>
        <nav>
          <a href={repo}>
            <Github /> GitHub
          </a>
          <a className="download" href="#download">
            <Download /> {ready ? 'Download' : 'Get bof'}
          </a>
        </nav>
      </header>
      <main>
        <div className="intro">
          <h1>
            Keep the <em>best frame.</em>
          </h1>
          <p>
            Fly through RAW and JPEG photos with the arrow keys. Pick your favorites and transfer the
            originals, all on your computer.
          </p>
        </div>
        <Demo />
        <div className="legend">
          <span>Click a photo to try it</span>
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> Browse
          </span>
          <span>
            <kbd>→</kbd> Select &amp; advance
          </span>
          <span>
            <kbd>←</kbd> Remove
          </span>
          <span>
            <kbd>F</kbd> Expand
          </span>
          <span>Double-click to zoom</span>
        </div>
        <Downloads />
      </main>
      <footer className="credits">
        <span>
          Built by <a href="https://fxi.io/">fxi</a> · <a href={repo + '/blob/main/LICENSE'}>MIT</a>
        </span>
        <span>
          Wildlife photographs © 2026 <a href="https://fxi.io/">fxi</a> ·{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
        </span>
      </footer>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
