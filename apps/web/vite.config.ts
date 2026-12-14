import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** FFN-14 — gera o tema do Tailwind a partir de `apps/web/design-tokens.json`. */
function designTokens(): Plugin {
  const arquivo = new URL("./design-tokens.json", import.meta.url);

  const css = () => {
    const t = JSON.parse(readFileSync(arquivo, "utf-8"));
    const kebab = (nome: string) => nome.replace(/[A-Z]/g, (l) => `-${l.toLowerCase()}`);
    const linhas = (prefixo: string, valores: Record<string, string>) =>
      Object.entries(valores)
        .map(([nome, valor]) => `--${prefixo}-${kebab(nome)}: ${valor};`)
        .join("");
    const apelidos = Object.keys(t.color.light)
      .map((nome) => `--color-${kebab(nome)}: var(--ffn-${kebab(nome)});`)
      .join("");

    return `
      @theme inline {
        --color-*: initial; --breakpoint-*: initial; --radius-*: initial; --shadow-*: initial;
        ${apelidos}
        --font-heading: "Montserrat Variable", ${t.font.heading};
        --font-body: "Inter Variable", ${t.font.body};
        ${linhas("radius", t.radius)}
        ${linhas("shadow", t.shadow)}
        --breakpoint-tablet: ${t.breakpoint.tablet};
        --breakpoint-desktop: ${t.breakpoint.desktop};
      }
      :root { color-scheme: light dark; ${linhas("ffn", t.color.light)} }
      @media (prefers-color-scheme: dark) { :root { ${linhas("ffn", t.color.dark)} } }
    `;
  };

  return {
    name: "design-tokens",
    enforce: "pre",
    transform(codigo, id) {
      if (!id.endsWith("estilos.css")) return undefined;
      this.addWatchFile(arquivo.pathname);
      return codigo.replace("/* @design-tokens */", css());
    },
  };
}

/** FFN-ADR-009 — manifest, ícones e service worker, com as cores dos design tokens. */
function appInstalavel(): Plugin {
  const ler = (caminho: string) => readFileSync(new URL(caminho, import.meta.url));
  const { color } = JSON.parse(ler("./design-tokens.json").toString("utf-8"));
  const icones = [192, 512].flatMap((lado) =>
    (["icon", "maskable"] as const).map((tipo) => ({
      arquivo: `${tipo}-${lado}.png`,
      src: `/icones/${tipo}-${lado}.png`,
      sizes: `${lado}x${lado}`,
      type: "image/png",
      purpose: tipo === "icon" ? "any" : "maskable",
    })),
  );
  const manifest = JSON.stringify({
    name: "FamFinance",
    short_name: "FamFinance",
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: color.light.background,
    theme_color: color.light.surface,
    icons: icones.map(({ arquivo: _, ...icone }) => icone),
  });

  return {
    name: "app-instalavel",
    apply: "build",
    enforce: "post",
    transformIndexHtml: () => [
      // Com credenciais: o Access protege também o manifest.
      {
        tag: "link",
        attrs: {
          rel: "manifest",
          href: "/manifest.webmanifest",
          crossorigin: "use-credentials",
        },
        injectTo: "head",
      },
      ...(["light", "dark"] as const).map((tema) => ({
        tag: "meta",
        attrs: {
          name: "theme-color",
          content: color[tema].surface,
          media: `(prefers-color-scheme: ${tema})`,
        },
        injectTo: "head" as const,
      })),
    ],
    generateBundle(_opcoes, pacote) {
      const versao = createHash("sha256").update(manifest);
      this.emitFile({ type: "asset", fileName: "manifest.webmanifest", source: manifest });
      for (const { arquivo, src } of icones) {
        const conteudo = ler(`../../assets/icones/${arquivo}`);
        versao.update(conteudo);
        this.emitFile({ type: "asset", fileName: src.slice(1), source: conteudo });
      }
      const pagina = pacote["index.html"];
      if (pagina?.type === "asset") versao.update(pagina.source);

      // A casca: "/" no lugar de index.html, que a Cloudflare redireciona. Fontes de
      // outros alfabetos ficam de fora e são baixadas se um dia forem usadas.
      const doPacote = Object.keys(pacote)
        .filter((nome) => nome.startsWith("assets/") && !/-(cyrillic|greek|vietnamese)/.test(nome))
        .sort();
      const casca = ["/", ...doPacote.map((nome) => `/${nome}`)];
      versao.update(casca.join());

      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: ler("./src/pwa/sw.js")
          .toString("utf-8")
          .replace("__VERSAO__", versao.digest("hex").slice(0, 12))
          .replace("__ARQUIVOS__", JSON.stringify(casca)),
      });
    },
  };
}

/** O preview (E2E) serve os mesmos cabeçalhos que a Cloudflare aplica aos assets. */
function cabecalhosPublicados(): Record<string, string> {
  const linhas = readFileSync(new URL("./public/_headers", import.meta.url), "utf-8").split(
    /\r?\n/,
  );
  return Object.fromEntries(
    linhas
      .filter((linha) => /^\s+\S/.test(linha))
      .map((linha) => {
        const [nome = "", ...valor] = linha.trim().split(": ");
        return [nome, valor.join(": ")];
      }),
  );
}

export default defineConfig({
  plugins: [designTokens(), tailwindcss(), react(), appInstalavel()],
  // Nada embutido como `data:`: a CSP só aceita arquivos do próprio endereço.
  build: { assetsInlineLimit: 0 },
  preview: { headers: cabecalhosPublicados() },
});
