import { defineConfig } from '@playwright/test'

const desktop = 'http://127.0.0.1:5213/'
const site = 'http://127.0.0.1:5214/bof/'
export default defineConfig({
  testDir: 'tests',
  workers: 2,
  use: { viewport: { width: 1440, height: 960 } },
  projects: [
    {
      name: 'desktop',
      testMatch: 'desktop.spec.ts',
      use: { baseURL: desktop, browserName: 'chromium' },
    },
    ...(['chromium', 'firefox', 'webkit'] as const).map((browserName) => ({
      name: browserName,
      testMatch: 'site.spec.ts',
      use: { baseURL: site, browserName },
    })),
  ],
  webServer: [
    { command: 'npx vite preview desktop --host 127.0.0.1 --port 5213 --strictPort', url: desktop },
    { command: 'npx vite preview site --host 127.0.0.1 --port 5214 --strictPort', url: site },
  ],
})
