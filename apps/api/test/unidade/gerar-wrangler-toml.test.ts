/**
 * FFN-15 — gerador do wrangler.toml.
 * FFN-15-CA-01: gera a configuração de produção ou falha sem publicar.
 * FFN-15-CA-02: nenhuma mensagem de erro carrega valor, só o nome do marcador.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  MARCADORES,
  VALORES_FICTICIOS,
  executar,
  gerarWranglerToml,
} from "../../../../scripts/gerar-wrangler-toml";

const modelo = [
  'routes = [{ pattern = "${FFN_APP_HOST}", custom_domain = true }]',
  "[vars]",
  'ADMIN_BOOTSTRAP_EMAIL = "${FFN_ADMIN_BOOTSTRAP_EMAIL}"',
  'ACCESS_AUD = "${FFN_ACCESS_AUD}"',
  'ACCESS_TEAM_DOMAIN = "${FFN_ACCESS_TEAM_DOMAIN}"',
  "[[d1_databases]]",
  'database_id = "${FFN_D1_DATABASE_ID}"',
  "",
].join("\n");

const valores = {
  FFN_APP_HOST: "app.teste.invalid",
  FFN_ADMIN_BOOTSTRAP_EMAIL: "admin@teste.invalid",
  FFN_ACCESS_AUD: "aud-teste-123",
  FFN_ACCESS_TEAM_DOMAIN: "time.teste.invalid",
  FFN_D1_DATABASE_ID: "00000000-1111-2222-3333-444444444444",
};

describe("FFN-15-CA-01 — gerar o wrangler.toml", () => {
  it("FFN-15-CA-01: troca os cinco marcadores pelos valores", () => {
    const saida = gerarWranglerToml(modelo, valores);

    expect(saida).toContain('pattern = "app.teste.invalid"');
    expect(saida).toContain('ADMIN_BOOTSTRAP_EMAIL = "admin@teste.invalid"');
    expect(saida).toContain('ACCESS_AUD = "aud-teste-123"');
    expect(saida).toContain('ACCESS_TEAM_DOMAIN = "time.teste.invalid"');
    expect(saida).toContain('database_id = "00000000-1111-2222-3333-444444444444"');
    expect(saida).not.toContain("${");
  });

  it("FFN-15-CA-01: valor ausente ou em branco falha e nada é gerado", () => {
    expect(() => gerarWranglerToml(modelo, { ...valores, FFN_ACCESS_AUD: undefined })).toThrow(
      /FFN_ACCESS_AUD/,
    );
    expect(() => gerarWranglerToml(modelo, { ...valores, FFN_APP_HOST: "   " })).toThrow(
      /FFN_APP_HOST/,
    );
  });

  it.each(['com"aspas', "com\\barra", "com\nquebra"])(
    "FFN-15-CA-01: valor que quebraria o TOML é recusado (%j)",
    (ruim) => {
      expect(() => gerarWranglerToml(modelo, { ...valores, FFN_ACCESS_AUD: ruim })).toThrow(
        /FFN_ACCESS_AUD/,
      );
    },
  );

  it.each([" com-espaco-no-fim ", "\tcom-tab", "com\u0000nulo", "com\u007fdel"])(
    "FFN-15-CA-01: espaço nas pontas ou caractere de controle é recusado (%j)",
    (ruim) => {
      expect(() => gerarWranglerToml(modelo, { ...valores, FFN_APP_HOST: ruim })).toThrow(
        /FFN_APP_HOST/,
      );
    },
  );

  it.each(['x = "${A-B}"', 'x = "${}"'])(
    "FFN-15-CA-01: marcador malformado no modelo falha (%s)",
    (ruim) => {
      expect(() => gerarWranglerToml(ruim, valores)).toThrow();
    },
  );

  it("FFN-15-CA-01: valor que reintroduz um marcador falha", () => {
    expect(() =>
      gerarWranglerToml(modelo, { ...valores, FFN_ACCESS_AUD: "${FFN_APP_HOST}" }),
    ).toThrow(/marcador/i);
  });

  it("FFN-15-CA-01: marcador desconhecido no modelo falha", () => {
    expect(() => gerarWranglerToml('x = "${FFN_OUTRO}"', valores)).toThrow(/FFN_OUTRO/);
  });

  it("FFN-15-CA-01: sobra de PREENCHER no modelo falha", () => {
    expect(() => gerarWranglerToml('x = "PREENCHER"', valores)).toThrow(/PREENCHER/);
  });

  it("FFN-15-CA-01: valor com `$&` entra literal, sem ser interpretado", () => {
    const saida = gerarWranglerToml(modelo, { ...valores, FFN_ACCESS_AUD: "a$&b$1" });

    expect(saida).toContain('ACCESS_AUD = "a$&b$1"');
  });
});

describe("FFN-15-CA-02 — erros sem valor", () => {
  it("FFN-15-CA-02: a mensagem cita o nome e nunca o valor", () => {
    let mensagem = "";
    try {
      gerarWranglerToml(modelo, { ...valores, FFN_ACCESS_AUD: 'segredo"123' });
    } catch (erro) {
      mensagem = (erro as Error).message;
    }

    expect(mensagem).toContain("FFN_ACCESS_AUD");
    expect(mensagem).not.toContain("segredo");
  });
});

describe("valores fictícios (CI e desenvolvimento local)", () => {
  it("cobrem exatamente os marcadores e geram um arquivo sem marcador", () => {
    expect(Object.keys(VALORES_FICTICIOS).sort()).toEqual([...MARCADORES].sort());
    expect(gerarWranglerToml(modelo, VALORES_FICTICIOS)).not.toContain("${");
  });
});

describe("FFN-15-CA-01 — execução (arquivo do modelo para o arquivo gerado)", () => {
  const pastas: string[] = [];
  const novaRaiz = () => {
    const raiz = mkdtempSync(join(tmpdir(), "ffn-wrangler-"));
    pastas.push(raiz);
    writeFileSync(join(raiz, "wrangler.toml.example"), modelo, "utf-8");
    return raiz;
  };
  afterEach(() => {
    for (const pasta of pastas.splice(0)) rmSync(pasta, { recursive: true, force: true });
  });

  it("FFN-15-CA-01: com os valores no ambiente grava o wrangler.toml e sai com 0", () => {
    const raiz = novaRaiz();

    const resultado = executar(raiz, [], valores);

    expect(resultado.codigo).toBe(0);
    expect(readFileSync(join(raiz, "wrangler.toml"), "utf-8")).toContain("aud-teste-123");
    expect(resultado.mensagem).not.toContain("aud-teste-123");
  });

  it("FFN-15-CA-01: faltando um valor sai com 1 e não grava nada", () => {
    const raiz = novaRaiz();

    const resultado = executar(raiz, [], { ...valores, FFN_ACCESS_AUD: undefined });

    expect(resultado.codigo).toBe(1);
    expect(resultado.mensagem).toContain("FFN_ACCESS_AUD");
    expect(existsSync(join(raiz, "wrangler.toml"))).toBe(false);
  });

  it("FFN-15-CA-01: --ficticio não sobrescreve um wrangler.toml existente fora do CI", () => {
    const raiz = novaRaiz();
    writeFileSync(join(raiz, "wrangler.toml"), "real", "utf-8");

    const fora = executar(raiz, ["--ficticio"], {});
    const noCi = executar(raiz, ["--ficticio"], { CI: "true" });

    expect(fora.codigo).toBe(1);
    expect(noCi.codigo).toBe(0);
    expect(readFileSync(join(raiz, "wrangler.toml"), "utf-8")).toContain(
      VALORES_FICTICIOS["FFN_APP_HOST"] as string,
    );
  });
});
