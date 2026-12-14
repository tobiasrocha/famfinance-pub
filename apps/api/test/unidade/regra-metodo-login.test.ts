/**
 * FFN-T10-CA-10 / CA-16 / CA-08 — regra do administrador (FFN-ADR-015): só Google.
 * Pura: o método entra por uma função assíncrona, chamada só quando necessário.
 */
import { FalhaDeRegra } from "@famfinance/core";
import { describe, expect, it, vi } from "vitest";

import { resolverIdentidade } from "../../src/_plataforma/auth/bootstrap";
import {
  exigirGoogleDoAdministrador,
  type Membro,
  type RepositorioIdentidade,
} from "../../src/_plataforma/auth/identidade";
import type { MetodoLogin } from "../../src/_plataforma/auth/metodo-login";

const com = (metodo: MetodoLogin) => vi.fn(() => Promise.resolve(metodo));

describe("exigirGoogleDoAdministrador", () => {
  it("FFN-T10-CA-10: administrador por código de e-mail é recusado em exigir", async () => {
    await expect(
      exigirGoogleDoAdministrador("administrador", com("codigo_email"), "exigir"),
    ).rejects.toMatchObject({ codigo: "entrar_com_google" });
  });

  it("FFN-T10-CA-10: administrador por código de e-mail é aceito em observar", async () => {
    await expect(
      exigirGoogleDoAdministrador("administrador", com("codigo_email"), "observar"),
    ).resolves.toBeUndefined();
  });

  it("FFN-T10-CA-10: administrador por Google é aceito", async () => {
    await expect(
      exigirGoogleDoAdministrador("administrador", com("google"), "exigir"),
    ).resolves.toBeUndefined();
  });

  it("FFN-T10-CA-10: método desconhecido (outro) é recusado em exigir", async () => {
    await expect(
      exigirGoogleDoAdministrador("administrador", com("outro"), "exigir"),
    ).rejects.toBeInstanceOf(FalhaDeRegra);
  });

  it.each(["adulto", "filho"] as const)(
    "FFN-T10-CA-08: %s entra por código sem consultar o método",
    async (papel) => {
      const metodo = com("codigo_email");

      await expect(exigirGoogleDoAdministrador(papel, metodo, "exigir")).resolves.toBeUndefined();

      expect(metodo).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, "", "EXIGIR", "qualquer"])(
    "FFN-T10-CA-10: modo %j vale como exigir (falha fechada)",
    async (modo) => {
      await expect(
        exigirGoogleDoAdministrador("administrador", com("codigo_email"), modo),
      ).rejects.toMatchObject({ codigo: "entrar_com_google" });
    },
  );

  it("FFN-T10-CA-10: em exigir, consulta indisponível propaga o erro (nunca libera)", async () => {
    const metodo = vi.fn(() => Promise.reject(new Error("fora do ar")));

    await expect(exigirGoogleDoAdministrador("administrador", metodo, "exigir")).rejects.toThrow(
      "fora do ar",
    );
  });

  it("FFN-T10-CA-10: em observar, consulta indisponível libera", async () => {
    const metodo = vi.fn(() => Promise.reject(new Error("fora do ar")));

    await expect(
      exigirGoogleDoAdministrador("administrador", metodo, "observar"),
    ).resolves.toBeUndefined();
  });
});

describe("observador do método de login", () => {
  it.each([
    ["google", "exigir", "aceito"],
    ["codigo_email", "observar", "observado"],
    ["outro", "exigir", "recusado"],
    ["codigo_email", undefined, "recusado"],
  ] as const)("FFN-T10-CA-10: %s em %s é %s", async (metodo, modo, resultado) => {
    const observador = vi.fn();

    await exigirGoogleDoAdministrador("administrador", com(metodo), modo, observador).catch(
      () => undefined,
    );

    expect(observador).toHaveBeenCalledExactlyOnceWith({
      metodo,
      modo: modo === "observar" ? "observar" : "exigir",
      resultado,
    });
  });

  it("FFN-T10-CA-10: consulta falha em observar vira observado com método outro", async () => {
    const observador = vi.fn();

    await exigirGoogleDoAdministrador(
      "administrador",
      () => Promise.reject(new Error("fora do ar")),
      "observar",
      observador,
    );

    expect(observador).toHaveBeenCalledExactlyOnceWith({
      metodo: "outro",
      modo: "observar",
      resultado: "observado",
    });
  });

  it("FFN-T10-CA-10: em exigir, consulta falha propaga sem evento", async () => {
    const observador = vi.fn();

    await expect(
      exigirGoogleDoAdministrador(
        "administrador",
        () => Promise.reject(new Error("fora do ar")),
        "exigir",
        observador,
      ),
    ).rejects.toThrow("fora do ar");

    expect(observador).not.toHaveBeenCalled();
  });

  it("FFN-T10-CA-10: adulto não gera evento", async () => {
    const observador = vi.fn();

    await exigirGoogleDoAdministrador("adulto", com("codigo_email"), "exigir", observador);

    expect(observador).not.toHaveBeenCalled();
  });

  it("FFN-T10-CA-10: resolverIdentidade entrega o membro recusado ao observador", async () => {
    const { repo } = repositorio(admin);
    const observador = vi.fn();

    await resolverIdentidade(repo, "a@x.com", undefined, {
      modo: "exigir",
      metodo: com("codigo_email"),
      observador,
    }).catch(() => undefined);

    expect(observador).toHaveBeenCalledExactlyOnceWith(
      { metodo: "codigo_email", modo: "exigir", resultado: "recusado" },
      admin,
    );
  });

  it("FFN-T10-CA-16: bootstrap recusado emite o evento sem membro", async () => {
    const { repo } = repositorio();
    const observador = vi.fn();

    await resolverIdentidade(repo, "a@x.com", "a@x.com", {
      modo: "exigir",
      metodo: com("codigo_email"),
      observador,
    }).catch(() => undefined);

    expect(observador).toHaveBeenCalledExactlyOnceWith(
      { metodo: "codigo_email", modo: "exigir", resultado: "recusado" },
      undefined,
    );
  });
});

function repositorio(membro?: Membro, jaHaUsuarios = membro !== undefined) {
  const criar = vi.fn((_email: string) => Promise.resolve());
  const repo: RepositorioIdentidade = {
    buscarMembroAtivo: vi.fn(() => Promise.resolve(membro)),
    existeUsuario: vi.fn(() => Promise.resolve(jaHaUsuarios)),
    criarPrimeiroAdministrador: criar,
  };
  return { repo, criar };
}

const admin: Membro = { usuarioId: "u1", familiaId: "f1", papel: "administrador" };

describe("resolverIdentidade — bootstrap concorrente", () => {
  /** Outra requisição cria o administrador entre a primeira busca e `existeUsuario`. */
  function corrida() {
    const buscar = vi
      .fn<RepositorioIdentidade["buscarMembroAtivo"]>()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue(admin);
    const criar = vi.fn((_email: string) => Promise.resolve());
    const repo: RepositorioIdentidade = {
      buscarMembroAtivo: buscar,
      existeUsuario: vi.fn(() => Promise.resolve(true)),
      criarPrimeiroAdministrador: criar,
    };
    return { repo, criar };
  }

  it("FFN-T10-CA-16: outra requisição criou; por Google devolve o membro", async () => {
    const { repo, criar } = corrida();

    const observador = vi.fn();

    const identidade = await resolverIdentidade(repo, "a@x.com", "a@x.com", {
      modo: "exigir",
      metodo: com("google"),
      observador,
    });

    expect(identidade).toEqual({ tipo: "membro", ...admin });
    expect(criar).not.toHaveBeenCalled();
    expect(observador).toHaveBeenCalledExactlyOnceWith(
      { metodo: "google", modo: "exigir", resultado: "aceito" },
      admin,
    );
  });

  it("FFN-T10-CA-16: existeUsuario falso e releitura com o administrador: método consultado uma vez", async () => {
    const repo: RepositorioIdentidade = {
      buscarMembroAtivo: vi
        .fn<RepositorioIdentidade["buscarMembroAtivo"]>()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValue(admin),
      existeUsuario: vi.fn(() => Promise.resolve(false)),
      criarPrimeiroAdministrador: vi.fn(() => Promise.resolve()),
    };
    const metodo = com("google");

    const identidade = await resolverIdentidade(repo, "a@x.com", "a@x.com", {
      modo: "exigir",
      metodo,
    });

    expect(identidade).toEqual({ tipo: "membro", ...admin });
    expect(metodo).toHaveBeenCalledTimes(1);
  });

  it("FFN-T10-CA-16: existeUsuario verdadeiro e releitura vazia vira sem_cadastro sem consultar o método", async () => {
    const { repo, criar } = repositorio(undefined, true);
    const metodo = com("codigo_email");

    const identidade = await resolverIdentidade(repo, "a@x.com", "a@x.com", {
      modo: "exigir",
      metodo,
    });

    expect(identidade).toEqual({ tipo: "sem_cadastro", email: "a@x.com" });
    expect(metodo).not.toHaveBeenCalled();
    expect(criar).not.toHaveBeenCalled();
  });

  it("FFN-T10-CA-16: e-mail que não é o de bootstrap não consulta existeUsuario nem cria", async () => {
    const existe = vi.fn(() => Promise.resolve(false));
    const { repo, criar } = repositorio();
    repo.existeUsuario = existe;

    await resolverIdentidade(repo, "f@x.com", "a@x.com", {
      modo: "exigir",
      metodo: com("google"),
    });

    expect(existe).not.toHaveBeenCalled();
    expect(criar).not.toHaveBeenCalled();
  });

  it("FFN-T10-CA-16: outra requisição criou; por código em exigir é recusado", async () => {
    const { repo } = corrida();

    await expect(
      resolverIdentidade(repo, "a@x.com", "a@x.com", {
        modo: "exigir",
        metodo: com("codigo_email"),
      }),
    ).rejects.toMatchObject({ codigo: "entrar_com_google" });
  });

  it("FFN-T10-CA-16: outra requisição criou; por código em observar devolve o membro", async () => {
    const { repo } = corrida();

    const identidade = await resolverIdentidade(repo, "a@x.com", "a@x.com", {
      modo: "observar",
      metodo: com("codigo_email"),
    });

    expect(identidade).toEqual({ tipo: "membro", ...admin });
  });

  it("FFN-T10-CA-16: quando a própria requisição criou, método e observador rodam uma vez", async () => {
    const buscar = vi
      .fn<RepositorioIdentidade["buscarMembroAtivo"]>()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue(admin);
    const repo: RepositorioIdentidade = {
      buscarMembroAtivo: buscar,
      existeUsuario: vi.fn(() => Promise.resolve(false)),
      criarPrimeiroAdministrador: vi.fn(() => Promise.resolve()),
    };
    const metodo = com("google");
    const observador = vi.fn();

    const identidade = await resolverIdentidade(repo, "a@x.com", "a@x.com", {
      modo: "exigir",
      metodo,
      observador,
    });

    expect(identidade).toEqual({ tipo: "membro", ...admin });
    expect(metodo).toHaveBeenCalledTimes(1);
    expect(observador).toHaveBeenCalledTimes(1);
  });
});

describe("resolverIdentidade", () => {
  it("FFN-T10-CA-16: bootstrap por código é recusado antes de criar o administrador", async () => {
    const { repo, criar } = repositorio();

    await expect(
      resolverIdentidade(repo, "a@x.com", "a@x.com", {
        modo: "exigir",
        metodo: com("codigo_email"),
      }),
    ).rejects.toMatchObject({ codigo: "entrar_com_google" });

    expect(criar).not.toHaveBeenCalled();
  });

  it("FFN-T10-CA-16: bootstrap por Google cria o administrador", async () => {
    const { repo, criar } = repositorio();

    await resolverIdentidade(repo, "a@x.com", "a@x.com", { modo: "exigir", metodo: com("google") });

    expect(criar).toHaveBeenCalledWith("a@x.com");
  });

  it("FFN-T10-CA-16: com usuarios já populada, o e-mail de bootstrap vira sem_cadastro sem consultar o método", async () => {
    const { repo, criar } = repositorio(undefined, true);
    const metodo = com("codigo_email");

    const identidade = await resolverIdentidade(repo, "a@x.com", "a@x.com", {
      modo: "exigir",
      metodo,
    });

    expect(identidade).toEqual({ tipo: "sem_cadastro", email: "a@x.com" });
    expect(metodo).not.toHaveBeenCalled();
    expect(criar).not.toHaveBeenCalled();
  });

  it("FFN-T10-CA-09: e-mail de fora não consulta o método", async () => {
    const { repo } = repositorio();
    const metodo = com("codigo_email");

    const identidade = await resolverIdentidade(repo, "f@x.com", "a@x.com", {
      modo: "exigir",
      metodo,
    });

    expect(identidade).toEqual({ tipo: "sem_cadastro", email: "f@x.com" });
    expect(metodo).not.toHaveBeenCalled();
  });

  it("FFN-T10-CA-08: adulto não consulta o método", async () => {
    const { repo } = repositorio({ ...admin, papel: "adulto" });
    const metodo = com("codigo_email");

    await resolverIdentidade(repo, "a@x.com", undefined, { modo: "exigir", metodo });

    expect(metodo).not.toHaveBeenCalled();
  });

  it("FFN-T10-CA-10: administrador existente por código é recusado", async () => {
    const { repo } = repositorio(admin);

    await expect(
      resolverIdentidade(repo, "a@x.com", undefined, {
        modo: "exigir",
        metodo: com("codigo_email"),
      }),
    ).rejects.toMatchObject({ codigo: "entrar_com_google" });
  });
});
