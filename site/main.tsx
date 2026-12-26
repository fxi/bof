import { createRoot } from 'react-dom/client'
import { Download, Github } from 'lucide-react'
import { Demo } from './Demo'
import { Downloads, hasDownloads, repo } from './Downloads'
import { Performance } from './Performance'
import './site.css'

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
            <Download /> {hasDownloads ? 'Download' : 'Get bof'}
          </a>
        </nav>
      </header>
      <main>
        <div className="intro">
          <h1>best of frames</h1>
          <p>
            <strong>Fast, local photo culling.</strong> Browse RAW and JPEG files with the arrow keys.
            Transfer your picks and their sidecars together.
          </p>
        </div>
        <Performance />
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
