/** FFN-15 — deploy manual e versionamento. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const raiz = join(__dirname, "../../../..");
const ler = (caminho: string) =>
  readFileSync(join(raiz, caminho), "utf-8").replaceAll("\r\n", "\n");

const cd = ler(".github/workflows/cd.yml");
const posicao = (trecho: string) => {
  const indice = cd.indexOf(trecho);
  expect(indice, trecho).toBeGreaterThan(-1);
  return indice;
};

describe("FFN-15 — CD de produção", () => {
  it("FFN-15: só o disparo manual publica", () => {
    const gatilhos = /\non:\n([\s\S]*?)\n(?=\S)/.exec(cd)?.[1] ?? "";

    expect(gatilhos.match(/^ {2}\w+:/gm)).toEqual(["  workflow_dispatch:"]);
  });

  it("FFN-15: configuração, migration, deploy, fumaça e rollback, nesta ordem", () => {
    const passos = [
      "node scripts/gerar-wrangler-toml.ts",
      "pnpm build",
      "d1 migrations apply famfinance-prod --remote",
      "run: pnpm exec wrangler deploy",
      "/api/v1/saude",
      "wrangler rollback",
    ].map(posicao);

    expect(passos).toEqual([...passos].sort((a, b) => a - b));
  });

  it("FFN-15-CA-01: a configuração é gerada dos cinco secrets e o CD não aceita marcador solto", () => {
    const passo = /- name: Gerar wrangler\.toml\n([\s\S]*?)(?=\n {6}- )/.exec(cd)?.[1] ?? "";

    for (const nome of [
      "FFN_ADMIN_BOOTSTRAP_EMAIL",
      "FFN_ACCESS_AUD",
      "FFN_ACCESS_TEAM_DOMAIN",
      "FFN_D1_DATABASE_ID",
      "FFN_APP_HOST",
    ]) {
      expect(passo, nome).toContain(`${nome}: \${{ secrets.${nome} }}`);
    }
    expect(cd).not.toContain("PREENCHER");
    expect(passo).not.toContain("--ficticio");
  });

  it("FFN-15-CA-02: nenhum endereço literal no CD; a fumaça usa o host do secret", () => {
    expect(cd).not.toMatch(/https?:\/\/(?!\$)[a-z0-9.-]+\.[a-z]{2,}/i);
    expect(cd).toContain("FFN_APP_HOST: ${{ secrets.FFN_APP_HOST }}");
    expect(cd).toMatch(/url=https:\/\/"?\$FFN_APP_HOST/);
  });

  it("FFN-15: rollback só depois de um deploy concluído", () => {
    expect(cd).toContain("if: failure() && steps.deploy.outcome == 'success'");
    expect(cd).toContain("wrangler rollback --yes");
  });

  it("FFN-15: segredos chegam por variável de ambiente, nunca dentro do script", () => {
    expect(cd).not.toMatch(/^(?!\s+[A-Z0-9_]+: ).*\$\{\{ secrets\./m);
  });

  it("FFN-15: a primeira versão publicada é a 0.1.0", () => {
    const config = JSON.parse(ler("release-please-config.json")) as {
      packages: Record<string, { "initial-version"?: string }>;
    };

    expect(config.packages["."]?.["initial-version"]).toBe("0.1.0");
  });
});

describe("FFN-15-CA-11 — o CD só publica tag de release que já está na main (B-042.1)", () => {
  const passoDe = (nome: string) =>
    new RegExp(`- name: ${nome}\\n([\\s\\S]*?)(?=\\n {6}- )`).exec(cd)?.[1] ?? "";

  it("valida a ref antes do checkout, pela variável de ambiente e sem a entrada dentro do script", () => {
    const validar = passoDe("Validar a ref");
    expect(posicao("- name: Validar a ref")).toBeLessThan(posicao("actions/checkout@"));
    expect(validar).toContain("REF: ${{ inputs.ref }}");
    expect(validar).toContain("^v[0-9]+\\.[0-9]+\\.[0-9]+$");
    // A entrada só pode aparecer em `env:` e no `ref:` do checkout, nunca num script.
    const usos = cd.split("\n").filter((l) => l.includes("inputs.ref"));
    for (const linha of usos) expect(linha).toMatch(
        /^\s+REF: \$\{\{ inputs\.ref \}\}$|^\s+ref: refs\/tags\/\$\{\{ inputs\.ref \}\}$|^\s+description:|^\s+group:/,
      );
    // Nenhum comando shell recebe a entrada por interpolação.
    expect(cd).not.toMatch(/run:.*\$\{\{ inputs\./);
  });

  it("faz o checkout da tag, com histórico e sem guardar credencial", () => {
    expect(cd).toContain("ref: refs/tags/${{ inputs.ref }}");
    expect(cd).toContain("fetch-depth: 0");
    expect(cd).toContain("persist-credentials: false");
  });

  it("confere que a tag é ancestral da main antes de gerar a configuração", () => {
    expect(posicao("git merge-base --is-ancestor HEAD origin/main")).toBeLessThan(
      posicao("- name: Gerar wrangler.toml"),
    );
  });

  it("só publica a tag de release mais recente já mesclada na main", () => {
    const passo = /- name: Conferir que a tag está na main\n([\s\S]*?)(?=\n {6}- )/.exec(cd)?.[1] ?? "";
    // Só `vX.Y.Z`: uma pré-versão (v0.27.0-rc.1) ordena acima da final e barraria a release.
    expect(passo).toContain("git tag --list 'v[0-9]*.[0-9]*.[0-9]*' --merged origin/main --sort=-v:refname");
    expect(passo).toContain("grep -E '^v[0-9]+\\.[0-9]+\\.[0-9]+$'");
    expect(passo).toContain("REF: ${{ inputs.ref }}");
    expect(passo).toContain("exit 1");
  });

  it("só publica o commit de release: a versão do package.json na tag é a da tag", () => {
    const passo = /- name: Conferir que a tag está na main\n([\s\S]*?)(?=\n {6}- )/.exec(cd)?.[1] ?? "";
    expect(passo).toContain("jq -r .version package.json");
    expect(passo).toContain('"${REF#v}"');
  });

  it("o CD não restaura cache (só código da main grava nele, mas o vetor some sem custo)", () => {
    expect(cd).not.toContain("cache: pnpm");
  });

  it("nenhum passo de segurança pode ser desligado, comentado ou ter o erro engolido", () => {
    expect(cd).not.toContain("continue-on-error");
    // O único `if:` do arquivo é o do rollback.
    expect(cd.match(/^[\s-]*if:/gm)).toHaveLength(1);
    for (const nome of ["Validar a ref", "Conferir que a tag está na main", "Mascarar variantes dos valores", "Conferir a configuração"]) {
      expect(cd, nome).toMatch(new RegExp(`^ {6}- name: ${nome}`, "m"));
    }
    expect(cd).not.toMatch(/set -x|--verbose|curl -v /);
  });

  it("a política do ambiente é o branch main: o comentário e o dispatch dizem isso", () => {
    expect(cd).toMatch(/ambiente `production`[^\n]*branch `main`/);
    expect(cd).not.toMatch(/só aceita tags/);
  });

  it("o input fala em tag de release e o comentário não diz que falta aprovação de ambiente", () => {
    expect(cd).toMatch(/description: "Tag de release/);
    expect(cd).not.toMatch(/Compensa a falta de ambientes/);
  });
});

describe("FFN-15-CA-11 — conferências antes do deploy e máscara das variantes (B-042.3)", () => {
  const passoDe = (nome: string) =>
    new RegExp(`- name: ${nome}[^\\n]*\\n([\\s\\S]*?)(?=\\n {6}- )`).exec(cd)?.[1] ?? "";

  it("mascara as variantes codificadas antes de qualquer wrangler", () => {
    const mascara = passoDe("Mascarar variantes");
    expect(mascara).toContain("::add-mask::");
    expect(mascara).toContain("@uri");
    // O wrangler imprime valor com 40 caracteres ou mais como os 37 primeiros + "...", e o
    // GitHub só mascara a string inteira: o prefixo também precisa de máscara.
    expect(mascara).toMatch(/\$\{#v\}"? -ge 40/);
    expect(mascara).toContain("${v:0:37}");
    // Todos os cinco valores de produção entram, inclusive o AUD (64 caracteres) e o id do banco.
    for (const nome of [
      "FFN_ADMIN_BOOTSTRAP_EMAIL",
      "FFN_ACCESS_AUD",
      "FFN_ACCESS_TEAM_DOMAIN",
      "FFN_D1_DATABASE_ID",
      "FFN_APP_HOST",
    ]) {
      expect(mascara, nome).toContain(`${nome}: \${{ secrets.${nome} }}`);
      expect(mascara, nome).toContain(`"$${nome}"`);
    }
    expect(posicao("- name: Mascarar variantes")).toBeLessThan(posicao("pnpm exec wrangler"));
  });

  it("confere o banco e os certificados do Access antes das migrations, só com resultado booleano", () => {
    const conferir = passoDe("Conferir a configuração");
    expect(posicao("- name: Conferir a configuração")).toBeLessThan(posicao("d1 migrations apply"));
    // O id vem da API pelo nome, e não do wrangler.toml gerado a partir do próprio secret.
    expect(conferir).toContain("d1 list --json");
    expect(conferir).toContain("famfinance-prod");
    expect(conferir).toMatch(/--retry 3 .*--retry-all-errors/);
    expect(conferir).toContain("/cdn-cgi/access/certs");
    // Nenhum valor vai ao log: o script não imprime as variáveis dos secrets.
    expect(conferir).not.toMatch(/echo[^\n]*\$\{?(FFN_|id\b|host\b)/);
  });
});

describe("FFN-15-CA-11 — a tag do release-please é só vX.Y.Z (B-042.2)", () => {
  it("não leva o nome do componente na tag e o manifesto tem uma versão X.Y.Z", () => {
    const config = JSON.parse(ler("release-please-config.json")) as {
      packages: Record<string, { "include-component-in-tag"?: boolean }>;
    };
    expect(config.packages["."]?.["include-component-in-tag"]).toBe(false);
    // A versão não é fixada: o release-please a sobe a cada release.
    const manifesto = JSON.parse(ler(".release-please-manifest.json")) as Record<string, string>;
    expect(Object.keys(manifesto)).toEqual(["."]);
    expect(manifesto["."]).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe("FFN-15-CA-03 — CI usa o modelo com valores fictícios", () => {
  const ci = ler(".github/workflows/ci.yml");

  it("FFN-15-CA-03: gera o arquivo fictício antes do dry-run e não usa secret de produção", () => {
    const gerar = ci.indexOf("node scripts/gerar-wrangler-toml.ts --ficticio");
    const dryRun = ci.indexOf("wrangler deploy --dry-run");

    expect(gerar).toBeGreaterThan(-1);
    expect(dryRun).toBeGreaterThan(gerar);
    expect(ci).not.toContain("secrets.FFN_");
  });
});
