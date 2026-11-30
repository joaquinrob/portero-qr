import { defineConfig } from '@playwright/test';

// Tests de pantalla (E2E). Necesitan la API, la web, Postgres con el seed y Mosquitto levantados:
//   docker compose up -d && pnpm dev            (en otra terminal)
//   pnpm --filter web test:e2e
// Por defecto usan el Edge instalado en Windows (no hace falta bajar navegadores). En Linux/Mac o en CI:
//   E2E_BROWSER=chromium pnpm --filter web exec playwright install chromium
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e/report' }]],
  outputDir: 'e2e/results',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    channel: process.env.E2E_BROWSER === 'chromium' ? undefined : (process.env.E2E_BROWSER ?? 'msedge'),
    viewport: { width: 1280, height: 800 },
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    acceptDownloads: true,
  },
});
