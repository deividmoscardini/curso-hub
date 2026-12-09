import { describe, expect, it } from "bun:test";
import {
  ehNovidade,
  filtrarAtualizacoes,
  formatarValorDetalhe,
  gerarCsvAtualizacoes,
  paginarAtualizacoes,
  textoBadgeNovidades,
  type Atualizacao,
  FILTROS_ATUALIZACOES_INICIAIS,
} from "../../../src/lib/atualizacoes.ts";

function linha(parcial: Partial<Atualizacao> = {}): Atualizacao {
  return {
    id: "1",
    data: "2026-12-09",
    ies_codigo: "411",
    tipo: "nova_oferta",
    aba: "Disciplinas",
    curso_sigla: "IA",
    curso_nome: "Inteligência Artificial",
    titulo: "Nova turma",
    descricao: "Oferta publicada",
    detalhes: null,
    criado_em: "2026-12-09T12:00:00Z",
    ...parcial,
  };
}

describe("badge de novidades", () => {
  it("mostra 99+ acima de 99 e esconde zero", () => {
    expect(textoBadgeNovidades(0)).toBe("");
    expect(textoBadgeNovidades(99)).toBe("99");
    expect(textoBadgeNovidades(100)).toBe("99+");
  });
});

describe("novidades", () => {
  it("marca todos os itens na primeira visita e só os posteriores depois", () => {
    expect(ehNovidade("2026-12-09T12:00:00Z", null)).toBe(true);
    expect(ehNovidade("2026-12-09T12:00:00Z", "2026-12-09T11:00:00Z")).toBe(true);
    expect(ehNovidade("2026-12-09T12:00:00Z", "2026-12-09T12:00:00Z")).toBe(false);
  });
});

describe("filtros", () => {
  it("aplica período de 7 dias e textos sem diferenciar maiúsculas", () => {
    const agora = new Date(2026, 11, 9, 12);
    const linhas = [
      linha({ id: "recente", data: "2026-12-03", curso_nome: "Gestão Ágil" }),
      linha({ id: "antiga", data: "2026-12-02" }),
    ];
    const filtradas = filtrarAtualizacoes(
      linhas,
      {
        ...FILTROS_ATUALIZACOES_INICIAIS,
        periodo: "7",
        curso: "gestão",
      },
      agora,
    );
    expect(filtradas.map((item) => item.id)).toEqual(["recente"]);
  });
});

describe("paginação e CSV", () => {
  it("limita a primeira página a 25 itens", () => {
    const linhas = Array.from({ length: 26 }, (_, indice) => linha({ id: String(indice) }));
    const pagina = paginarAtualizacoes(linhas, 1);
    expect(pagina.itens).toHaveLength(25);
    expect(pagina.totalPaginas).toBe(2);
  });

  it("exporta os campos pedidos com ponto e vírgula e BOM UTF-8", () => {
    const csv = gerarCsvAtualizacoes([linha({ titulo: "Turma; especial" })], { "411": "PUC Rio" });
    expect(
      csv.startsWith(
        '\uFEFF"data";"ies_nome";"tipo";"aba";"curso_sigla";"curso_nome";"titulo";"descricao"',
      ),
    ).toBe(true);
    expect(csv).toContain('"PUC Rio";"Nova oferta"');
    expect(csv).toContain('"Turma; especial"');
  });
});

describe("detalhes", () => {
  it("formata somente valores ISO de data como dd/mmm/aaaa", () => {
    expect(formatarValorDetalhe("2026-12-09", "pt")).toBe("09/dez/2026");
    expect(formatarValorDetalhe("20", "pt")).toBe("20");
  });
});
