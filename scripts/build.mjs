import './libraw.mjs'
import { run } from '@tauri-apps/cli'

// Use a plain disk image layout without asking macOS to automate Finder.
if (process.platform === 'darwin') process.env.CI = 'true'
await run(['build', ...process.argv.slice(2)], 'npm run build')
