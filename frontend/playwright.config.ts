import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

// Separate ports from the normal dev setup (8080 / 5173), so the test can run while you work.
const backendPort = Number(process.env.E2E_BACKEND_PORT ?? 8081);
const frontendPort = Number(process.env.E2E_FRONTEND_PORT ?? 5174);
const mvnw = process.platform === 'win32' ? '.\\mvnw.cmd' : './mvnw';

/**
 * The example journey in a real browser against the real backend and runner. Postgres and the runner must be up
 * (docker compose up -d postgres runner). The backend is started with LLM_PROVIDER=canned: fixed answers instead
 * of a model, so the test is fast and its text is known. Servers already running on these ports are reused.
 */
export default defineConfig({
  testDir: './e2e',
  // traces and screenshots of failures; outside the project because a synced folder (OneDrive) locks trace files
  outputDir: process.env.E2E_OUTPUT_DIR ?? join(tmpdir(), 'researchgraph-e2e'),
  timeout: 5 * 60_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${frontendPort}`,
    // the installed Chrome by default; E2E_CHANNEL=chromium uses Playwright's own (npx playwright install chromium)
    channel: process.env.E2E_CHANNEL ?? 'chrome',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: `${mvnw} -q spring-boot:run`,
      cwd: '../backend',
      port: backendPort,
      timeout: 180_000,
      reuseExistingServer: true,
      env: {
        SERVER_PORT: String(backendPort),
        LLM_PROVIDER: 'canned',
        // the hashed word vectors of the canned provider need lower cut-offs than nomic-embed-text
        RESEARCHGRAPH_WORKERS_CLUSTERSIMILARITY: '0.3',
        RESEARCHGRAPH_WORKERS_LINKSIMILARITY: '0.3',
      },
    },
    {
      command: `npm run dev -- --port ${frontendPort} --strictPort --bypass-lock`,
      port: frontendPort,
      timeout: 60_000,
      reuseExistingServer: true,
      env: { BACKEND_URL: `http://localhost:${backendPort}` },
    },
  ],
});
