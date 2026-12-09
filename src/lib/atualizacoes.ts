export type IdiomaAtualizacoes = "pt" | "es";

export type PeriodoAtualizacoes = "hoje" | "7" | "30" | "90" | "todos";

export interface Atualizacao {
  id: string;
  data: string;
  ies_codigo: string;
  tipo: string;
  aba: string | null;
  curso_sigla: string | null;
  curso_nome: string | null;
  titulo: string;
  descricao: string | null;
  detalhes: unknown;
  criado_em: string;
}

export interface FiltrosAtualizacoes {
  periodo: PeriodoAtualizacoes;
  ies: string;
  tipo: string;
  aba: string;
  curso: string;
  busca: string;
}

export const FILTROS_ATUALIZACOES_INICIAIS: FiltrosAtualizacoes = {
  periodo: "todos",
  ies: "todas",
  tipo: "todos",
  aba: "todas",
  curso: "",
  busca: "",
};

const LABELS_TIPO: Record<IdiomaAtualizacoes, Record<string, string>> = {
  pt: {
    nova_oferta: "Nova oferta",
    data_alterada: "Data alterada",
    campo_alterado: "Campo alterado",
    oferta_removida: "Oferta removida",
    novo_curso: "Novo curso",
    curso_descontinuado: "Curso descontinuado",
    marco: "Marco",
  },
  es: {
    nova_oferta: "Nueva oferta",
    data_alterada: "Fecha modificada",
    campo_alterado: "Campo modificado",
    oferta_removida: "Oferta eliminada",
    novo_curso: "Nuevo curso",
    curso_descontinuado: "Curso descontinuado",
    marco: "Hito",
  },
};

const MESES: Record<IdiomaAtualizacoes, string[]> = {
  pt: ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"],
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
};

export function labelTipoAtualizacao(tipo: string, idioma: IdiomaAtualizacoes = "pt"): string {
  return LABELS_TIPO[idioma][tipo] ?? tipo;
}

export function textoBadgeNovidades(total: number): string {
  if (total <= 0) return "";
  return total > 99 ? "99+" : String(total);
}

export function ehNovidade(criadoEm: string, ultimaVisita: string | null): boolean {
  if (!ultimaVisita) return true;
  const criado = Date.parse(criadoEm);
  const visita = Date.parse(ultimaVisita);
  return Number.isFinite(criado) && Number.isFinite(visita) && criado > visita;
}

function partesDataIso(valor: string): { ano: number; mes: number; dia: number } | null {
  const match = valor.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return { ano: Number(match[1]), mes: Number(match[2]), dia: Number(match[3]) };
}

export function formatarDataAbreviada(
  valor: string | null | undefined,
  idioma: IdiomaAtualizacoes = "pt",
): string {
  if (!valor) return "—";
  const partes = partesDataIso(valor);
  if (!partes) return valor;
  return `${String(partes.dia).padStart(2, "0")}/${MESES[idioma][partes.mes - 1] ?? String(partes.mes).padStart(2, "0")}/${partes.ano}`;
}

export function formatarValorDetalhe(valor: unknown, idioma: IdiomaAtualizacoes = "pt"): string {
  if (valor == null || valor === "") return "—";
  if (typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return formatarDataAbreviada(valor, idioma);
  }
  return String(valor);
}

export function formatarVisitaAtualizacoes(
  valor: string,
  idioma: IdiomaAtualizacoes = "pt",
): string {
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return valor;
  const dia = String(data.getDate()).padStart(2, "0");
  const mes = MESES[idioma][data.getMonth()];
  const hora = String(data.getHours()).padStart(2, "0");
  const minuto = String(data.getMinutes()).padStart(2, "0");
  return `${dia}/${mes}/${data.getFullYear()} ${hora}:${minuto}`;
}

function dataLocal(valor: string): Date | null {
  const partes = partesDataIso(valor);
  if (!partes) return null;
  return new Date(partes.ano, partes.mes - 1, partes.dia);
}

export function diferencaDiasCalendario(data: string, agora = new Date()): number | null {
  const alvo = dataLocal(data);
  if (!alvo) return null;
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  return Math.round((hoje.getTime() - alvo.getTime()) / 86_400_000);
}

function normalizar(valor: string | null): string {
  return (valor ?? "").toLocaleLowerCase("pt-BR");
}

export function filtrarAtualizacoes(
  linhas: Atualizacao[],
  filtros: FiltrosAtualizacoes,
  agora = new Date(),
): Atualizacao[] {
  const curso = filtros.curso.trim().toLocaleLowerCase("pt-BR");
  const busca = filtros.busca.trim().toLocaleLowerCase("pt-BR");

  return linhas.filter((linha) => {
    if (filtros.ies !== "todas" && linha.ies_codigo !== filtros.ies) return false;
    if (filtros.tipo !== "todos" && linha.tipo !== filtros.tipo) return false;
    if (filtros.aba !== "todas" && linha.aba !== filtros.aba) return false;

    const diferenca = diferencaDiasCalendario(linha.data, agora);
    if (filtros.periodo === "hoje" && diferenca !== 0) return false;
    if (["7", "30", "90"].includes(filtros.periodo)) {
      const limite = Number(filtros.periodo);
      if (diferenca == null || diferenca < 0 || diferenca >= limite) return false;
    }

    if (
      curso &&
      !`${normalizar(linha.curso_sigla)} ${normalizar(linha.curso_nome)}`.includes(curso)
    ) {
      return false;
    }
    if (
      busca &&
      !`${normalizar(linha.titulo)} ${normalizar(linha.descricao)} ${normalizar(linha.curso_nome)}`.includes(
        busca,
      )
    ) {
      return false;
    }
    return true;
  });
}

export function paginarAtualizacoes(
  linhas: Atualizacao[],
  pagina: number,
  porPagina = 25,
): { itens: Atualizacao[]; paginaAtual: number; totalPaginas: number } {
  const totalPaginas = Math.max(1, Math.ceil(linhas.length / porPagina));
  const paginaAtual = Math.min(Math.max(1, pagina), totalPaginas);
  const inicio = (paginaAtual - 1) * porPagina;
  return { itens: linhas.slice(inicio, inicio + porPagina), paginaAtual, totalPaginas };
}

function csvCampo(valor: unknown): string {
  return `"${String(valor ?? "").replace(/"/g, '""')}"`;
}

export function gerarCsvAtualizacoes(
  linhas: Atualizacao[],
  nomesIes: Record<string, string>,
): string {
  const cabecalho = [
    "data",
    "ies_nome",
    "tipo",
    "aba",
    "curso_sigla",
    "curso_nome",
    "titulo",
    "descricao",
  ];
  const registros = linhas.map((linha) => [
    linha.data,
    nomesIes[linha.ies_codigo] ?? linha.ies_codigo,
    labelTipoAtualizacao(linha.tipo, "pt"),
    linha.aba,
    linha.curso_sigla ?? "",
    linha.curso_nome ?? "",
    linha.titulo,
    linha.descricao,
  ]);
  return `\uFEFF${[cabecalho, ...registros].map((registro) => registro.map(csvCampo).join(";")).join("\r\n")}`;
}
