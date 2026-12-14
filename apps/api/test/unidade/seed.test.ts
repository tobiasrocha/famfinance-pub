/**
 * FFN-19 — Seed de desenvolvimento.
 * Unidade: trava de ambiente, argumentos aceitos e conteúdo dos dados fictícios,
 * sem tocar em D1.
 */
import { describe, expect, it, vi } from "vitest";

import {
  DADOS_SEED,
  executarSeed,
  lerAdministradorPreview,
  lerArgumentos,
} from "../../../../scripts/seed";

const ULID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

describe("FFN-19 — seed recusa produção", () => {
  it.each(["production", "PRODUCTION", " production "])(
    "FFN-19: recusa executar quando ENVIRONMENT=%j, sem emitir SQL",
    (ambiente) => {
      const executar = vi.fn();

      expect(() => executarSeed({ ambiente, executar })).toThrow(/produção/);
      expect(executar).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, "development", "preview"])(
    "FFN-19: executa quando ENVIRONMENT=%j",
    (ambiente) => {
      const executar = vi.fn();

      executarSeed({ ambiente, executar });

      expect(executar).toHaveBeenCalledTimes(1);
    },
  );

  it("FFN-19: não aceita --remote nem outro argumento que mude o destino", () => {
    expect(() => lerArgumentos(["--remote"])).toThrow();
    expect(() => lerArgumentos(["--env=production"])).toThrow();
    expect(() => lerArgumentos(["--persist-to="])).toThrow();
  });

  it("FFN-19: aceita apenas --persist-to para escolher a pasta do D1 local", () => {
    expect(lerArgumentos([])).toEqual({});
    expect(lerArgumentos(["--persist-to=pasta"])).toEqual({ persistTo: "pasta" });
  });
});

describe("FFN-19 — dados fictícios do seed", () => {
  const { familia, usuarios, flags } = DADOS_SEED;

  it("FFN-19: Família Exemplo com 3 adultos (um deles administrador) e 1 criança", () => {
    expect(familia.nome).toBe("Família Exemplo");
    expect(usuarios.map((usuario) => usuario.papel).sort()).toEqual([
      "administrador",
      "adulto",
      "adulto",
      "filho",
    ]);
  });

  it("FFN-19: flags iniciais help_center_enabled ligada e sugestoes_enabled desligada", () => {
    expect(flags).toEqual([
      { chave: "help_center_enabled", ligada: true },
      { chave: "sugestoes_enabled", ligada: false },
    ]);
  });

  it("FFN-19: IDs ULID distintos e e-mails somente em example.com", () => {
    const ids = [familia.id, ...usuarios.map((usuario) => usuario.id)];

    for (const id of ids) expect(id).toMatch(ULID);
    expect(new Set(ids).size).toBe(ids.length);
    for (const usuario of usuarios) expect(usuario.email).toMatch(/@example\.com$/);
  });
});

describe("FFN-19 — seed de preview", () => {
  const toml = 'ADMIN_BOOTSTRAP_EMAIL = "admin@example.com"  # comentário';

  it("FFN-19: só o administrador, com o e-mail de ADMIN_BOOTSTRAP_EMAIL", () => {
    expect(lerAdministradorPreview(toml)).toMatchObject({
      nome: "Administrador Exemplo",
      email: "admin@example.com",
      papel: "administrador",
    });
  });

  it("FFN-19: falha se ADMIN_BOOTSTRAP_EMAIL não estiver definido", () => {
    expect(() => lerAdministradorPreview("[vars]")).toThrow(/ADMIN_BOOTSTRAP_EMAIL/);
  });

  it("FFN-19: o SQL de preview não leva os usuários fictícios", () => {
    const executar = vi.fn<(sql: string) => void>();

    executarSeed({
      ambiente: "preview",
      executar,
      usuarios: [lerAdministradorPreview(toml)],
    });

    const sql = executar.mock.calls[0]?.[0] ?? "";
    expect(sql).toContain("admin@example.com");
    expect(sql).not.toContain("adulto@example.com");
    expect(sql.match(/INSERT INTO usuarios/g)).toHaveLength(1);
  });

  it("FFN-19: --sql-preview só gera arquivo e não combina com --persist-to", () => {
    expect(lerArgumentos(["--sql-preview=seed.sql"])).toEqual({ sqlPreview: "seed.sql" });
    expect(() => lerArgumentos(["--sql-preview=a.sql", "--persist-to=pasta"])).toThrow();
  });
});
