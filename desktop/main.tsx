import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Copy, FolderClosed, FolderOutput, X } from 'lucide-react'
import { Workspace, type Controls } from '../ui/Workspace'
import type { Folder } from '../ui/model'
import { desktop } from './adapter'

function App() {
  const [source, setSource] = useState<Folder | null>(null)
  const [target, setTarget] = useState<Folder | null>(null)
  const [busy, setBusy] = useState(true)
  const [message, notify] = useState('')
  useEffect(() => {
    desktop
      .startup()
      .then(setSource)
      .catch((e) => notify(String(e)))
      .finally(() => setBusy(false))
  }, [])
  async function open(write: boolean) {
    if (busy) return
    if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
    setBusy(true)
    notify('')
    try {
      const folder = await desktop.folder(write)
      if (folder) {
        if (write) setTarget(folder)
        else {
          setTarget(null)
          setSource(folder)
        }
      }
      return folder
    } catch (e) {
      notify(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="desktop">
      <Session key={source?.token ?? 0} {...{ source, target, open, busy, setBusy, notify }} />
      {message && (
        <button className="notice" role="alert" onClick={() => notify('')}>
          {message}
          <X />
        </button>
      )}
    </main>
  )
}

type Props = {
  source: Folder | null
  target: Folder | null
  busy: boolean
  open: (write: boolean) => Promise<Folder | null | undefined>
  setBusy: (v: boolean) => void
  notify: (v: string) => void
}
function Session({ source, target, open, busy, setBusy, notify }: Props) {
  const [moved, setMoved] = useState(new Set<number>())
  const [progress, setProgress] = useState('')
  const [result, setResult] = useState('')
  useEffect(() => {
    if (result) {
      const timer = setTimeout(() => setResult(''), 5000)
      return () => clearTimeout(timer)
    }
  }, [result])

  async function transfer({ selected, resetRail }: Controls, moveFiles: boolean) {
    const dest = target || (await open(true))
    if (!dest) return
    const ids = selected.flatMap((row) => row.files)
    const verb = moveFiles ? 'Moving' : 'Copying'
    const complete = new Set<number>()
    let finished = false
    function report(count: number) {
      if (finished) return
      setProgress(verb + ' ' + count + ' / ' + ids.length)
      if (moveFiles && count > 0) complete.add(ids[count - 1])
    }
    setBusy(true)
    notify('')
    setResult('')
    setProgress(verb + ' 0 / ' + ids.length)
    try {
      await desktop.transfer(dest.token, ids, moveFiles, report)
      if (moveFiles) ids.forEach((id) => complete.add(id))
      setResult(
        (moveFiles ? 'Moved ' : 'Copied ') + ids.length + (ids.length === 1 ? ' file' : ' files'),
      )
    } catch (e) {
      if (String(e) !== 'Move cancelled') {
        const partial = complete.size
          ? 'Moved ' + complete.size + ' of ' + ids.length + ' files. Reopen Source to refresh. '
          : ''
        notify(partial + String(e))
      }
    } finally {
      finished = true
      if (complete.size) {
        const done = selected.filter((row) => row.files.every((id) => complete.has(id)))
        setMoved((prev) => new Set([...prev, ...done.map((row) => row.id)]))
        if (done.length === selected.length) resetRail()
      }
      setBusy(false)
      setProgress('')
    }
  }

  return (
    <Workspace
      adapter={desktop}
      source={source}
      busy={busy}
      moved={moved}
      notify={notify}
      chooseSource={() => void open(false)}
      locations={({ visible, total, selected, status }) => (
        <>
          <div className="location">
            <button disabled={busy} onClick={() => open(false)} title={source?.name}>
              <FolderClosed />
              <span>Source</span>
              <span>{source?.name || 'Choose folder'}</span>
            </button>
            <output aria-live="polite">{progress || result || status}</output>
            <span aria-label="Photos in range / total">
              [{visible}/{total}]
            </span>
          </div>
          <div className="location">
            <button disabled={busy} onClick={() => open(true)} title={target?.name}>
              <FolderOutput />
              <span>Target</span>
              <span>{target?.name || 'Choose folder'}</span>
            </button>
            <span aria-label="Selected photos">[{selected.length}]</span>
          </div>
        </>
      )}
      actions={(controls) => (
        <>
          <button disabled={controls.disabled} onClick={() => transfer(controls, false)}>
            <Copy />
            Copy
          </button>
          <button disabled={controls.disabled} onClick={() => transfer(controls, true)}>
            <FolderOutput />
            Move
          </button>
        </>
      )}
    />
  )
}
createRoot(document.getElementById('root')!).render(<App />)
