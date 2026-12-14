/** FFN-12 — a configuração do Playwright cobre os 3 viewports e sobe o servidor (B-041). */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const raiz = join(__dirname, "../../../..");
const config = readFileSync(join(raiz, "playwright.config.ts"), "utf-8");

describe("playwright.config", () => {
  it("exporta uma configuração (não a função defineConfig) com e2e, 3 viewports e servidor", () => {
    expect(config).toMatch(/export default defineConfig\(\{/);
    expect(config).toMatch(/testDir:\s*"e2e"/);
    for (const nome of ["mobile", "tablet", "desktop"]) expect(config).toContain(`name: "${nome}"`);
    expect(config).toMatch(/webServer:\s*\{/);
  });
});
