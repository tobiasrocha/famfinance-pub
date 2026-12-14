import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  // Os testes simulam a API na página; o service worker só entra em pwa.spec.ts.
  use: { baseURL: "http://localhost:4173", locale: "pt-BR", serviceWorkers: "block" },
  // Viewports: mobile, tablet e desktop.
  projects: [
    { name: "mobile", use: { viewport: { width: 375, height: 667 } } },
    { name: "tablet", use: { viewport: { width: 768, height: 1024 } } },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command:
      "node node_modules/vite/bin/vite.js build apps/web && node node_modules/vite/bin/vite.js preview apps/web --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
  },
});
