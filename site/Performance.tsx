import { ChevronDown } from 'lucide-react'
import result from './benchmark.json'

const { hardware, files, firstMs, nextMs, indexMs, metadataMs, runs } = result
const scale = files * result.repetitions
const number = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 })
const rate = Math.round((scale * 1000) / indexMs.median / 100) * 100

export function Performance() {
  return (
    <section className="performance" aria-label="Desktop performance">
      <dl className="readings">
        <div>
          <dt>First preview</dt>
          <dd>
            {number(firstMs.median)} <span>ms</span>
          </dd>
          <dd>Folder of {files} Canon CR3 files</dd>
        </div>
        <div>
          <dt>Next frame</dt>
          <dd>
            {number(nextMs.median)} <span>ms</span>
          </dd>
          <dd>Sequential · prefetch on</dd>
        </div>
        <div>
          <dt>File indexing</dt>
          <dd>
            {number(rate)} <span>entries/s</span>
          </dd>
          <dd>{number(scale)} clones · excludes EXIF</dd>
        </div>
      </dl>
      <details className="method">
        <summary>
          <span>
            {hardware.cpu} · {runs} runs · median
          </span>{' '}
          <span>
            Method <ChevronDown />
          </span>
        </summary>
        <div className="measurements">
          <div>
            <h2>Desktop benchmark</h2>
            <p>
              bof {result.version} release build on {hardware.cpu}, {hardware.memoryGiB} GB RAM, internal
              SSD and macOS {hardware.macOS}. Each run starts with a fresh catalog. The operating
              system’s disk cache stays enabled.
            </p>
            <p>
              We measured the first decoded preview from folder initialization, excluding app launch. The
              original set contained {files} Canon EOS R7 RAW files ({Math.round(result.bytes / 1e6)}{' '}
              MB). We timed {runs * (files - 1)} steps from the down arrow to the next decoded preview,
              with prefetch enabled. We paused {result.delay} ms before each simulated keypress. Timings
              exclude display refresh.
            </p>
            <p>
              For the scale test, we cloned that set {result.repetitions} times on APFS. The indexing
              rate uses the median time to discover and group {number(scale)} entries, rounded to the
              nearest hundred entries per second. Metadata reads overlap with indexing. Both times below
              start at the scan request.
            </p>
            <a href="https://github.com/fxi/bof/tree/main/scripts/benchmark">
              Reproduce the benchmark ↗
            </a>
          </div>
          <table>
            <caption>Elapsed time in milliseconds</caption>
            <thead>
              <tr>
                <th scope="col">Measurement</th>
                <th scope="col">Median</th>
                <th scope="col">
                  <abbr title="95th percentile">p95</abbr>
                </th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['First preview', firstMs],
                  ['Next frame', nextMs],
                  ['Index complete', indexMs],
                  ['Metadata complete', metadataMs],
                ] as const
              ).map(([label, data]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{number(data.median)}</td>
                  <td>{number(data.p95)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}
