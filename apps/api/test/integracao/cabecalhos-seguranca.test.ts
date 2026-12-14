/** FFN-07 — cabeçalhos de segurança. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { criarApp } from "../../src/_plataforma/http/app";

const ESPERADOS = {
  "strict-transport-security": "max-age=31536000",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
};

describe("FFN-07 — API", () => {
  it.each([
    ["sucesso", "/api/v1/saude", 200],
    ["sem sessão", "/api/v1/eu", 401],
    ["rota inexistente", "/nada", 404],
  ])("FFN-07: resposta de %s leva os cabeçalhos e não é guardada", async (_caso, rota, status) => {
    const resposta = await criarApp().request(rota, {}, {});

    expect(resposta.status).toBe(status);
    expect(Object.fromEntries(resposta.headers)).toMatchObject({
      ...ESPERADOS,
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
      "cache-control": "no-store",
    });
  });
});

describe("FFN-07 — telas (_headers dos assets)", () => {
  const arquivo = readFileSync(join(__dirname, "../../../web/public/_headers"), "utf-8");
  const cabecalhos = Object.fromEntries(
    arquivo
      .split(/\r?\n/)
      .filter((linha) => /^\s+\S/.test(linha))
      .map((linha) => {
        const [nome = "", ...valor] = linha.trim().split(": ");
        return [nome.toLowerCase(), valor.join(": ")];
      }),
  );

  it("FFN-07: mesmos cabeçalhos da API, para todos os caminhos", () => {
    expect(arquivo).toMatch(/^\/\*\r?$/m);
    expect(cabecalhos).toMatchObject(ESPERADOS);
  });

  it("FFN-07: CSP estrita, sem unsafe-inline nem origem externa", () => {
    const csp = cabecalhos["content-security-policy"] ?? "";

    for (const diretiva of [
      "default-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
    ]) {
      expect(csp).toContain(diretiva);
    }
    expect(csp).not.toMatch(/unsafe|https?:|\*|data:/);
  });
});
