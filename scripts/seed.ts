/**
 * FFN-19 — Seed de desenvolvimento (`pnpm db:seed`, T-001.4).
 *
 * Grava somente no D1 LOCAL, com dados fictícios: `--local` é fixo e nenhum
 * argumento permite outro destino. Para o preview, `--sql-preview=<arquivo>` apenas
 * gera o SQL (só o administrador), que o pipeline aplica no D1 de preview.
 * Recusa executar com ENVIRONMENT=production.
 * Reexecutar não duplica nem sobrescreve o que já existe (`ON CONFLICT DO NOTHING`).
 *
 * Executado direto pelo Node (remoção de tipos nativa, Node >= 22.18): use apenas
 * sintaxe TypeScript apagável e imports de módulos `node:`.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

type Papel = "administrador" | "adulto" | "filho";
type Usuario = { id: string; nome: string; email: string; papel: Papel };

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");

const CRIADO_EM = "2026-01-01T00:00:00.000Z";

export const DADOS_SEED = {
  familia: { id: "01JFFNSEED0000000000000001", nome: "Família Exemplo" },
  // FFN-19: 3 adultos (um deles o administrador) e 1 criança (papel `filho`).
  usuarios: [
    {
      id: "01JFFNSEED0000000000000002",
      nome: "Adulto Administrador Exemplo",
      email: "administrador@example.com",
      papel: "administrador" as Papel,
    },
    {
      id: "01JFFNSEED0000000000000003",
      nome: "Adulto Exemplo",
      email: "adulto@example.com",
      papel: "adulto" as Papel,
    },
    {
      id: "01JFFNSEED0000000000000005",
      nome: "Adulto Filho Exemplo",
      email: "adulto2@example.com",
      papel: "adulto" as Papel,
    },
    {
      id: "01JFFNSEED0000000000000004",
      nome: "Filho Exemplo",
      email: "filho@example.com",
      papel: "filho" as Papel,
    },
  ],
  flags: [
    // Dono: administrador da família. Permanente, sem data de remoção (FFN-19).
    { chave: "help_center_enabled", ligada: true },
    // Dono: administrador da família. Permanente, sem data de remoção (FFN-19).
    { chave: "sugestoes_enabled", ligada: false },
  ],
};

function literal(valor: string | number): string {
  return typeof valor === "number" ? String(valor) : `'${valor.replaceAll("'", "''")}'`;
}

function inserir(tabela: string, linha: Record<string, string | number>): string {
  const colunas = Object.keys(linha).join(", ");
  const valores = Object.values(linha).map(literal).join(", ");
  return `INSERT INTO ${tabela} (${colunas}) VALUES (${valores}) ON CONFLICT DO NOTHING;`;
}

/** FFN-19: no preview só o administrador é criado; os demais ele cadastra. */
export function lerAdministradorPreview(wranglerToml: string): Usuario {
  const email = /^ADMIN_BOOTSTRAP_EMAIL\s*=\s*"([^"]+)"/m.exec(wranglerToml)?.[1];
  if (email === undefined) {
    throw new Error("ADMIN_BOOTSTRAP_EMAIL não definido no wrangler.toml.");
  }
  return { id: "01JFFNSEED0000000000000002", nome: "Administrador Exemplo", email, papel: "administrador" };
}

/** FFN-19: 4 contas e cerca de 200 lançamentos dos últimos 3 meses, todos fictícios. */
function gerarFinancas(familiaId: string, autorId: string, hoje: Date): string[] {
  const id = (n: number) => `01JFFNSEED${String(n).padStart(16, "0")}`;
  const contas = [
    ["Corrente Exemplo", "corrente", 250_000],
    ["Cartão Exemplo", "cartao", 0],
    ["Investimento Exemplo", "investimento", 1_000_000],
    ["Cofrinho Exemplo", "cofrinho", 50_000],
  ] as const;
  const categorias = [
    ["Mercado", "despesa"],
    ["Energia", "despesa"],
    ["Combustível", "despesa"],
    ["Farmácia", "despesa"],
    ["Passeios", "despesa"],
    ["Salário", "receita"],
  ] as const;
  const dia = (atras: number) =>
    new Date(hoje.getTime() - atras * 86_400_000).toISOString().slice(0, 10);

  const lancamentos = Array.from({ length: 200 }, (_, i) => {
    const salario = i % 33 === 0;
    const indice = salario ? 5 : i % 5;
    const [nome, tipo] = categorias[indice] ?? categorias[0];
    const atras = Math.floor((i * 90) / 200);
    // Os mais recentes ficam em aberto, para haver o que pagar.
    const pago = atras > 5;
    return inserir("lancamentos", {
      id: id(1000 + i),
      familia_id: familiaId,
      tipo,
      estado: pago ? "pago" : "previsto",
      conta_id: id(100 + (salario ? 0 : i % 2)),
      categoria_id: id(200 + indice),
      descricao: `${nome} (exemplo)`,
      descricao_busca: `${nome} (exemplo)`
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase(),
      valor_centavos: salario ? 600_000 : 1500 + ((i * 977) % 18_000),
      vencimento: dia(atras),
      ...(pago && { pago_em: dia(atras) }),
      criado_por: autorId,
      criado_em: CRIADO_EM,
      atualizado_em: CRIADO_EM,
    });
  });

  return [
    ...contas.map(([nome, tipo, saldo], i) =>
      inserir("contas", {
        id: id(100 + i),
        familia_id: familiaId,
        nome,
        tipo,
        saldo_inicial_centavos: saldo,
        criado_em: CRIADO_EM,
      }),
    ),
    ...categorias.map(([nome, tipo], i) =>
      inserir("categorias", { id: id(200 + i), familia_id: familiaId, nome, tipo }),
    ),
    ...lancamentos,
  ];
}

function gerarSqlSeed(usuarios: Usuario[], comFinancas: boolean): string {
  const { familia, flags } = DADOS_SEED;
  return [
    inserir("familias", { id: familia.id, nome: familia.nome, criada_em: CRIADO_EM }),
    ...usuarios.map((usuario) =>
      inserir("usuarios", {
        id: usuario.id,
        familia_id: familia.id,
        nome: usuario.nome,
        email: usuario.email,
        papel: usuario.papel,
        ativo: 1,
        criado_em: CRIADO_EM,
      }),
    ),
    ...flags.map((flag) =>
      inserir("feature_flags", {
        familia_id: familia.id,
        chave: flag.chave,
        ligada: flag.ligada ? 1 : 0,
        atualizada_em: CRIADO_EM,
      }),
    ),
    ...(comFinancas ? gerarFinancas(familia.id, usuarios[0]?.id ?? "", new Date()) : []),
  ].join("\n");
}

export function executarSeed(dependencias: {
  ambiente: string | undefined;
  executar: (sql: string) => void;
  usuarios?: Usuario[];
}): void {
  if (dependencias.ambiente?.trim().toLowerCase() === "production") {
    throw new Error("Seed recusado: dados fictícios nunca são gravados em produção.");
  }
  // Dados financeiros fictícios só no local; o preview recebe apenas o administrador.
  const { usuarios } = dependencias;
  dependencias.executar(gerarSqlSeed(usuarios ?? DADOS_SEED.usuarios, usuarios === undefined));
}

export function lerArgumentos(argumentos: string[]): { persistTo?: string; sqlPreview?: string } {
  const opcoes: { persistTo?: string; sqlPreview?: string } = {};
  for (const argumento of argumentos) {
    const [, nome, valor] = /^--(persist-to|sql-preview)=(.+)$/.exec(argumento) ?? [];
    if (valor === undefined) {
      throw new Error(`Argumento não aceito: ${argumento}. O seed grava apenas no D1 local.`);
    }
    opcoes[nome === "persist-to" ? "persistTo" : "sqlPreview"] = valor;
  }
  if (opcoes.persistTo !== undefined && opcoes.sqlPreview !== undefined) {
    throw new Error("Use --persist-to ou --sql-preview, não os dois.");
  }
  return opcoes;
}

function executarNoD1Local(sql: string, persistTo: string | undefined): void {
  const pasta = mkdtempSync(join(tmpdir(), "ffn-seed-"));
  try {
    const arquivo = join(pasta, "seed.sql");
    writeFileSync(arquivo, sql, "utf-8");
    const argumentos = ["d1", "execute", "DB", "--local", `--file=${arquivo}`];
    if (persistTo !== undefined) argumentos.push(`--persist-to=${resolve(persistTo)}`);
    // Chama o JS do wrangler pelo próprio Node: sem shell, igual no Windows e no Linux.
    execFileSync(
      process.execPath,
      [join(RAIZ, "node_modules", "wrangler", "bin", "wrangler.js"), ...argumentos],
      { cwd: RAIZ, stdio: ["ignore", "pipe", "pipe"] },
    );
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
}

const chamadoDireto =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (chamadoDireto) {
  try {
    const { persistTo, sqlPreview } = lerArgumentos(process.argv.slice(2));
    const ambiente = process.env.ENVIRONMENT;
    if (sqlPreview === undefined) {
      executarSeed({ ambiente, executar: (sql) => executarNoD1Local(sql, persistTo) });
      console.log("Seed aplicado no D1 local (registros existentes foram mantidos).");
    } else {
      const toml = readFileSync(join(RAIZ, "wrangler.toml"), "utf-8");
      executarSeed({
        ambiente,
        usuarios: [lerAdministradorPreview(toml)],
        executar: (sql) => writeFileSync(resolve(sqlPreview), sql, "utf-8"),
      });
      console.log("SQL de preview gerado; nenhum banco foi alterado.");
    }
  } catch (erro) {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  }
}
