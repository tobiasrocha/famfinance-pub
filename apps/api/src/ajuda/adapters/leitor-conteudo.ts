/**
 * FFN-22 — artigos de `content/ajuda/` embutidos no Worker (regra `Text` do wrangler).
 * Artigo novo entra aqui; o teste de ajuda reprova se faltar algum.
 */
import administradorFaq from "../../../../../content/ajuda/administrador/faq.md";
import administradorGuia from "../../../../../content/ajuda/administrador/guia.md";
import adultoEnviarPdfConta from "../../../../../content/ajuda/adulto/enviar-pdf-conta.md";
import adultoFaq from "../../../../../content/ajuda/adulto/faq.md";
import adultoGuia from "../../../../../content/ajuda/adulto/guia.md";
import adultoImportarEConciliar from "../../../../../content/ajuda/adulto/importar-e-conciliar.md";
import adultoLancarDespesa from "../../../../../content/ajuda/adulto/lancar-despesa.md";
import adultoOrcamentoEMetas from "../../../../../content/ajuda/adulto/orcamento-e-metas.md";
import comumAcessibilidade from "../../../../../content/ajuda/comum/acessibilidade.md";
import comumPrimeirosPassos from "../../../../../content/ajuda/comum/primeiros-passos.md";
import comumPrivacidadeEDados from "../../../../../content/ajuda/comum/privacidade-e-dados.md";
import filhoFaq from "../../../../../content/ajuda/filho/faq.md";
import filhoGuia from "../../../../../content/ajuda/filho/guia.md";
import glossario from "../../../../../content/ajuda/glossario.md";
import index from "../../../../../content/ajuda/index.md";
import type { LeitorConteudo } from "../application/portas";
import { lerArtigo } from "../domain/artigo";

// Na ordem em que o índice é exibido.
const ARTIGOS = Object.entries({
  index: index,
  "comum/primeiros-passos": comumPrimeirosPassos,
  "administrador/guia": administradorGuia,
  "administrador/faq": administradorFaq,
  "adulto/guia": adultoGuia,
  "adulto/faq": adultoFaq,
  "adulto/lancar-despesa": adultoLancarDespesa,
  "adulto/enviar-pdf-conta": adultoEnviarPdfConta,
  "adulto/importar-e-conciliar": adultoImportarEConciliar,
  "adulto/orcamento-e-metas": adultoOrcamentoEMetas,
  "filho/guia": filhoGuia,
  "filho/faq": filhoFaq,
  "comum/privacidade-e-dados": comumPrivacidadeEDados,
  "comum/acessibilidade": comumAcessibilidade,
  glossario: glossario,
}).map(([slug, markdown]) => lerArtigo(slug, markdown));

export const leitorConteudo: LeitorConteudo = { artigos: () => ARTIGOS };
