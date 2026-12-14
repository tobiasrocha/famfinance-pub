/** FFN-14 — cores só via design tokens, com contraste WCAG 2.2 AA. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const raiz = join(__dirname, "../../../..");
const tokens = JSON.parse(readFileSync(join(raiz, "apps/web/design-tokens.json"), "utf-8")) as {
  color: Record<"light" | "dark", Record<string, string>>;
};

function luminancia(cor: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const canal = parseInt(cor.slice(i, i + 2), 16) / 255;
    return canal <= 0.03928 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a: string, b: string): number {
  const [clara = 0, escura = 0] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (clara + 0.05) / (escura + 0.05);
}

describe("FFN-14 — design tokens", () => {
  it.each(["light", "dark"] as const)("contraste da paleta no tema %s", (tema) => {
    const cor = (nome: string) => tokens.color[tema][nome] ?? "";
    for (const fundo of ["background", "surface"]) {
      for (const texto of ["text", "textMuted", "primary", "success", "warning", "error"]) {
        expect(contraste(cor(texto), cor(fundo)), `${texto}/${fundo}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(contraste(cor("border"), cor(fundo)), `border/${fundo}`).toBeGreaterThanOrEqual(3);
    }
    expect(contraste(cor("onPrimary"), cor("primary"))).toBeGreaterThanOrEqual(4.5);
  });

  it("nenhuma cor fixa no código do PWA", () => {
    const pasta = join(raiz, "apps/web/src");
    const comCor = readdirSync(pasta, { recursive: true, encoding: "utf-8" })
      .filter((arquivo) => /\.(tsx?|css)$/.test(arquivo))
      .filter((arquivo) =>
        /#[0-9a-f]{3,8}\b|\b(rgb|hsl)a?\(/i.test(readFileSync(join(pasta, arquivo), "utf-8")),
      );

    expect(comCor).toEqual([]);
  });
});
