// Run from the project root. Keep the pinned sources out of both frontend builds.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs'

const name = 'LibRaw-0.22.3'
const base = '.build/deps'
const archive = base + '/' + name + '.tar.gz'
const expected = '789f3c33466210a1a0907f747a97c715d21bbf4af712f257fcbbd90111b227e4'
mkdirSync(base, { recursive: true })
const cached = existsSync(archive)
if (!cached) {
  execFileSync(
    'curl',
    [
      '--retry',
      '3',
      '-fsSL',
      'https://www.libraw.org/data/' + name + '.tar.gz',
      '-o',
      archive + '.part',
    ],
    { stdio: 'inherit' },
  )
}
const hash = createHash('sha256')
  .update(readFileSync(cached ? archive : archive + '.part'))
  .digest('hex')
if (hash !== expected) throw Error('Invalid LibRaw archive. Clear .build/deps and try again.')
if (!cached) renameSync(archive + '.part', archive)
if (!existsSync(base + '/' + name + '/Makefile.am')) {
  execFileSync('tar', ['-xzf', archive, '-C', base], { stdio: 'inherit' })
}
