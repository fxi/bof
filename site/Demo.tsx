import { useState } from 'react'
import { ArrowDown, ArrowUp, Check, Plus, RotateCcw, Undo2, X, FolderOutput } from 'lucide-react'
import { Workspace, type Controls } from '../ui/Workspace'
import { demo, sample } from './adapter'

function Review({ selected }: Controls) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="review" disabled={!selected.length} onClick={() => setOpen(true)}>
        <FolderOutput />
        Review ({selected.length})
      </button>
      {open && (
        <dialog
          className="summary"
          aria-label="Transfer preview"
          ref={(d) => {
            if (d && !d.open) d.showModal()
          }}
          onCancel={() => setOpen(false)}
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false)
          }}
        >
          <div>
            <button aria-label="Close review" onClick={() => setOpen(false)}>
              <X />
            </button>
            <h2>Transfer preview</h2>
            <p>
              {selected.length} {selected.length === 1 ? 'photo' : 'photos'} selected
            </p>
            <ul>
              {selected.map((p) => (
                <li key={p.id}>
                  <img alt={p.path} src={import.meta.env.BASE_URL + 'photos/thumbs/' + p.path} />
                </li>
              ))}
            </ul>
            <p>
              In the desktop app, choose a target folder to copy these originals with their paired images
              and sidecars. Move removes the originals from the source after confirmation.
            </p>
            <p>This demo leaves your files untouched.</p>
          </div>
        </dialog>
      )}
    </>
  )
}
function Playback({ step, picked, toggle, undo, position, count }: Controls) {
  return (
    <div className="playback">
      <button aria-label="Previous photo" disabled={position <= 1} onClick={() => step(-1)}>
        <ArrowUp />
      </button>
      <button className="pick" onClick={toggle} aria-pressed={picked}>
        {picked ? (
          <>
            <Check />
            Selected
          </>
        ) : (
          <>
            <Plus />
            Select
          </>
        )}
      </button>
      <button aria-label="Next photo" disabled={position >= count} onClick={() => step(1)}>
        <ArrowDown />
      </button>
      <button aria-label="Undo selection" title="Undo selection" onClick={undo}>
        <Undo2 />
      </button>
    </div>
  )
}

export function Demo() {
  const [session, reset] = useState(0)
  const [message, notify] = useState('')
  return (
    <section aria-label="Interactive demo" className="demo">
      <header className="titlebar">
        <div className="lights" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <span>
          Wildlife <span className="separator">/</span> Interactive demo
        </span>
        <button
          onClick={() => {
            reset(session + 1)
            notify('')
          }}
        >
          <RotateCcw /> Reset
        </button>
      </header>
      <Workspace
        key={session}
        adapter={demo}
        source={sample}
        notify={notify}
        locations={(controls) => <Playback {...controls} />}
        actions={(controls) => <Review {...controls} />}
      />
      {message && <div role="alert">{message}</div>}
    </section>
  )
}
