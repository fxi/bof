import { execFileSync, spawn } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as wait } from 'node:timers/promises'
import { build } from 'vite'

const runs = 10
const delay = 250
const repetitions = 56
if (process.platform !== 'darwin' || !process.argv[2])
  throw Error('Usage on macOS: npm run benchmark -- /path/to/one-day-CR3-folder')
const source = realpathSync(process.argv[2])
const files = readdirSync(source, { withFileTypes: true })
  .filter((entry) => entry.isFile() && !entry.name.startsWith('.') && /\.cr3$/i.test(entry.name))
  .map((entry) => join(source, entry.name))
  .sort()
if (files.length !== 18) throw Error('Use a folder containing 18 individual CR3 files')
const bytes = files.reduce((sum, file) => sum + statSync(file).size, 0)
const version = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')).version
const system = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim()
const hardware = {
  cpu: system('sysctl', '-n', 'machdep.cpu.brand_string'),
  memoryGiB: Number(system('sysctl', '-n', 'hw.memsize')) / 2 ** 30,
  macOS: system('sw_vers', '-productVersion'),
}

mkdirSync('.build', { recursive: true })
const temp = mkdtempSync(resolve('.build/bench-run-'))
const target = resolve('.build/bench-target')
const identifier = 'io.fxi.bof.benchmark'
const large = join(temp, 'scale')
const output = resolve('.build/benchmark.json')

async function prepare() {
  mkdirSync(large)
  execFileSync(
    'xcrun',
    ['swift', 'scripts/benchmark/clone.swift', large, String(repetitions), ...files],
    { stdio: 'inherit' },
  )
  const outDir = join(temp, 'ui')
  await build({
    root: 'desktop',
    build: { outDir, emptyOutDir: true },
    define: { __SHOOT_SIZE__: String(files.length), __REVIEW_DELAY__: String(delay) },
    plugins: [
      {
        name: 'local-benchmark',
        enforce: 'pre',
        transform(code, id) {
          if (id === resolve('desktop/main.tsx'))
            return "import '../scripts/benchmark/probe.js'\n" + code
        },
      },
    ],
  })
  const config = { identifier, build: { frontendDist: outDir, beforeBuildCommand: null } }
  execFileSync(
    process.execPath,
    ['scripts/build.mjs', '--ci', '--no-bundle', '--config', JSON.stringify(config)],
    {
      stdio: 'inherit',
      env: { ...process.env, CARGO_TARGET_DIR: target },
    },
  )
}

async function session(folder, expected) {
  const home = mkdtempSync(join(temp, 'home-'))
  const dbPath = join(home, 'Library/Application Support', identifier, 'bof.sqlite')
  const child = spawn(join(target, 'release/bof'), [folder], {
    env: { ...process.env, HOME: home },
    stdio: 'inherit',
  })
  const stopped = new Promise((resolve) => child.once('close', resolve))
  let db
  try {
    for (let i = 0; i < 600; i++) {
      await wait(100)
      if (child.exitCode !== null || child.signalCode) throw Error('The benchmark window closed early')
      if (!existsSync(dbPath)) continue
      db ??= new DatabaseSync(dbPath, { readOnly: true, timeout: 1000 })
      const row = db.prepare("SELECT meta FROM culling WHERE k='benchmark-result'").get()
      if (!row) continue
      const result = JSON.parse(row.meta)
      if (result.error) throw Error(result.error)
      if (
        result.count !== expected ||
        result.steps.length !== (folder === source ? files.length - 1 : 0)
      )
        throw Error('Unexpected photo count. Use a single-day folder containing only the 18 CR3s.')
      return result
    }
    throw Error('Timed out waiting for the desktop measurement')
  } finally {
    db?.close()
    child.kill('SIGTERM')
    await stopped
  }
}

function summary(values) {
  if (!values.every((v) => Number.isFinite(v) && v > 0)) throw Error('Invalid duration')
  const sorted = values.toSorted((a, b) => a - b)
  const mid = sorted.length / 2
  return {
    median: (sorted[mid - 1] + sorted[mid]) / 2,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
  }
}

try {
  await prepare()
  const samples = []
  for (let i = 0; i < runs; i++) {
    const shoot = await session(source, files.length)
    const scale = await session(large, files.length * repetitions)
    samples.push({
      firstMs: shoot.firstMs,
      steps: shoot.steps,
      indexMs: scale.scanMs,
      metadataMs: scale.metadataMs,
    })
    console.log(
      'Completed pair',
      i + 1,
      'of',
      runs,
      '· first preview',
      shoot.firstMs,
      'ms · scale index',
      scale.scanMs,
      'ms',
    )
  }
  const result = {
    version,
    hardware,
    runs,
    files: files.length,
    bytes,
    repetitions,
    delay,
    firstMs: summary(samples.map((s) => s.firstMs)),
    nextMs: summary(samples.flatMap((s) => s.steps)),
    indexMs: summary(samples.map((s) => s.indexMs)),
    metadataMs: summary(samples.map((s) => s.metadataMs)),
  }
  const round = (_, value) => (typeof value === 'number' ? Number(value.toFixed(3)) : value)
  writeFileSync(output, JSON.stringify(result, round, 2) + '\n')
  console.log('Aggregate timings saved to .build/benchmark.json', result)
} finally {
  rmSync(temp, { recursive: true, force: true })
}
