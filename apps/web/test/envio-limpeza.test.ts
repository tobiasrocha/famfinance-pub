/** FFN-T10-CA-21 / CA-22 — contar o que não foi enviado, enviar a fila e zerar a memória dela. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/offline/armazenamento", () => ({
  apagar: vi.fn(() => Promise.resolve()),
  gravar: vi.fn(() => Promise.resolve()),
  listar: vi.fn(() => Promise.resolve([])),
}));

const despesa = (clientId: string) => ({
  clientId,
  criadoEm: "2026-12-10T10:00:00.000Z",
  payload: {
    tipo: "despesa" as const,
    contaId: "c1",
    categoriaId: "k1",
    valorCentavos: 1000,
    vencimento: "2026-12-10",
    pagoEm: "2026-12-10",
  },
});

async function carregar() {
  vi.resetModules();
  vi.stubGlobal("window", { addEventListener: vi.fn(), setTimeout, clearTimeout });
  vi.stubGlobal("document", { addEventListener: vi.fn(), visibilityState: "visible" });
  return import("../src/rotas/lancar/envio");
}

describe("fila: limpeza e envio", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("conta as despesas esperando, pendentes e recusadas", async () => {
    const envio = await carregar();
    await envio.abrirFila("u1");
    envio.agendar(despesa("01"));
    envio.agendar(despesa("02"));

    expect(envio.contarNaoEnviadas()).toBe(2);
  });

  it("depois de limpar, a despesa nova ainda é gravada no aparelho", async () => {
    const envio = await carregar();
    const { gravar } = await import("../src/offline/armazenamento");
    await envio.abrirFila("u1");

    envio.pausarFila();
    envio.zerarFila();
    envio.retomarFila();
    envio.agendar(despesa("02"));

    expect(gravar).toHaveBeenCalledWith("fila", "02", expect.anything());
  });

  it("pausada, a fila não grava nem envia", async () => {
    const envio = await carregar();
    const { gravar } = await import("../src/offline/armazenamento");
    await envio.abrirFila("u1");
    vi.mocked(gravar).mockClear();

    envio.pausarFila();
    envio.agendar(despesa("03"));

    expect(gravar).not.toHaveBeenCalled();
  });

  it("um envio em voo que volta depois da limpeza não ressuscita a despesa", async () => {
    const envio = await carregar();
    const { gravar } = await import("../src/offline/armazenamento");
    let responder: (resposta: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolver) => (responder = resolver))),
    );
    await envio.abrirFila("u1");
    envio.agendar(despesa("04"));
    await vi.advanceTimersByTimeAsync(envio.PRAZO_DESFAZER_MS);
    vi.mocked(gravar).mockClear();

    envio.pausarFila();
    envio.zerarFila();
    envio.retomarFila();
    responder(Response.json([{ clientId: "04", resultado: "rejeitada" }]));
    await vi.advanceTimersByTimeAsync(0);

    expect(gravar).not.toHaveBeenCalled();
    expect(envio.contarNaoEnviadas()).toBe(0);
  });

  it("uma leitura do aparelho em voo que termina depois da limpeza não recoloca as despesas", async () => {
    const envio = await carregar();
    const { listar } = await import("../src/offline/armazenamento");
    let terminar: (guardadas: unknown[]) => void = () => undefined;
    vi.mocked(listar).mockImplementationOnce(
      () =>
        new Promise<never[]>((resolver) => {
          terminar = resolver as (guardadas: unknown[]) => void;
        }),
    );
    const fetchMock = vi.fn(() => Promise.resolve(Response.json([])));
    vi.stubGlobal("fetch", fetchMock);

    const abrindo = envio.abrirFila("u1");
    envio.pausarFila();
    envio.zerarFila();
    envio.retomarFila();
    terminar([{ usuarioId: "u1", despesa: despesa("05"), recusada: false }]);
    await abrindo;
    await vi.advanceTimersByTimeAsync(0);

    expect(envio.contarNaoEnviadas()).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("zerarFila esquece tudo e cancela o prazo do Desfazer", async () => {
    const envio = await carregar();
    await envio.abrirFila("u1");
    envio.agendar(despesa("01"));

    envio.pausarFila();
    envio.zerarFila();
    await vi.advanceTimersByTimeAsync(envio.PRAZO_DESFAZER_MS * 2);

    expect(envio.contarNaoEnviadas()).toBe(0);
  });

  it("enviarFila libera quem espera o Desfazer e aguarda o envio terminar", async () => {
    const envio = await carregar();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(Response.json([{ clientId: "01", resultado: "criada" }]))),
    );
    await envio.abrirFila("u1");
    envio.agendar(despesa("01"));

    await envio.enviarFila();

    expect(envio.contarNaoEnviadas()).toBe(0);
  });
});
