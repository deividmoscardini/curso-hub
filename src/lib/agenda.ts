// Modo Agenda do Calendário: transforma as linhas das 4 abas em eventos
// por dia ("o que acontece em 05/02/2026"). Cada coluna de data de uma
// linha vira um evento; eventos iguais no mesmo dia (ex.: a mesma data de
// captação repetida em todas as disciplinas de uma entrada) viram um só.

import type { AbaCalendario } from "@/lib/colunas-calendario";

export interface LinhaAgenda {
  id: string;
  tenant_id: string;
  aba: AbaCalendario;
  dados: Record<string, unknown>;
}

export interface EventoAgenda {
  /** YYYY-MM-DD */
  data: string;
  aba: AbaCalendario;
  tenantId: string;
  /** Nome da coluna de data, já limpo (ex.: "LIVE 1"). */
  marco: string;
  /** Curso/oferta/turma a que o evento se refere. */
  descricao: string;
  /** Detalhe extra, ex.: disciplina ou turma. Pode ser vazio. */
  detalhe: string;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Colunas com data que não são marcos do calendário.
const IGNORAR = new Set(["DATA DE INSERÇÃO"]);

// 48 linhas antigas de Disciplinas gravaram as datas com chaves camelCase
// (vindas do motor). Mapeia para o nome da planilha para aparecerem juntas.
const CAMEL_PARA_PLANILHA: Record<string, string> = {
  inicioCaptacao: "INÍCIO CAPTAÇÃO",
  terminoCaptacao: "TÉRMINO CAPTAÇÃO",
  dataInicio: "DATA INÍCIO",
  dataFim: "DATA FIM",
  liveEstudoCaso: "LIVE ESTUDO DE CASO (SEMANA 2)",
  liveFechamento: "LIVE DE FECHAMENTO (SEMANA 3)",
  questionario: "QUESTIONÁRIO (SEMANA 4)",
};

function texto(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

/** Primeiro valor não vazio entre as chaves (tolera espaços nas chaves). */
function campo(dados: Record<string, unknown>, ...chaves: string[]): string {
  for (const c of chaves) {
    const v = texto(dados[c] ?? dados[c + " "] ?? dados[c.trim()]);
    if (v) return v;
  }
  return "";
}

export function limparMarco(chave: string): string {
  const mapeada = CAMEL_PARA_PLANILHA[chave];
  return (mapeada ?? chave).replace(/\s+/g, " ").trim();
}

function descrever(aba: AbaCalendario, d: Record<string, unknown>): { descricao: string; detalhe: string } {
  if (aba === "disciplinas") {
    const cod = campo(d, "CÓD CURSO", "codCurso");
    const curso = campo(d, "CURSO", "curso");
    const entrada = campo(d, "ENTRADA CAPTAÇÃO", "entrada");
    return {
      descricao: [cod, curso, entrada].filter(Boolean).join(" · "),
      detalhe: [campo(d, "DISCIPLINA", "disciplina"), campo(d, "CÓDIGO DA TURMA", "codigoTurma")]
        .filter(Boolean)
        .join(" · "),
    };
  }
  if (aba === "projeto_aplicacao") {
    const cod = campo(d, "CÓD. DO CURSO");
    const curso = campo(d, "CURSO");
    const oferta = campo(d, "OFERTA");
    return {
      descricao: [cod, curso, oferta].filter(Boolean).join(" · "),
      detalhe: campo(d, "TURMA"),
    };
  }
  return { descricao: campo(d, "OFERTA") || "—", detalhe: "" };
}

// Marcos que se repetem em toda disciplina/turma de uma mesma entrada:
// para eles o detalhe (disciplina/turma) é descartado e os eventos se
// fundem num só por curso+entrada.
const MARCOS_DA_ENTRADA = new Set(["INÍCIO CAPTAÇÃO", "TÉRMINO CAPTAÇÃO", "DATA LIMITE DE ENTURMAÇÃO"]);

/** Eventos do intervalo [de, ate] (YYYY-MM-DD, inclusive), sem repetidos. */
export function eventosNoIntervalo(linhas: LinhaAgenda[], de: string, ate: string): EventoAgenda[] {
  const vistos = new Set<string>();
  const out: EventoAgenda[] = [];
  for (const l of linhas) {
    const dados = l.dados ?? {};
    let base: { descricao: string; detalhe: string } | null = null;
    for (const [chave, valor] of Object.entries(dados)) {
      if (typeof valor !== "string" || !ISO.test(valor)) continue;
      if (valor < de || valor > ate) continue;
      const marco = limparMarco(chave);
      if (IGNORAR.has(marco)) continue;
      base ??= descrever(l.aba, dados);
      const detalhe = MARCOS_DA_ENTRADA.has(marco) ? "" : base.detalhe;
      const k = [valor, l.tenant_id, l.aba, marco, base.descricao, detalhe].join("|");
      if (vistos.has(k)) continue;
      vistos.add(k);
      out.push({ data: valor, aba: l.aba, tenantId: l.tenant_id, marco, descricao: base.descricao, detalhe });
    }
  }
  return out;
}

export const ORDEM_ABAS: AbaCalendario[] = ["disciplinas", "projeto_aplicacao", "prova_substitutiva", "fechamento"];

/** Agrupa os eventos de um dia: aba → marco → eventos, em ordem estável. */
export function agruparDia(eventos: EventoAgenda[]) {
  const porAba = new Map<AbaCalendario, Map<string, EventoAgenda[]>>();
  for (const e of eventos) {
    let m = porAba.get(e.aba);
    if (!m) porAba.set(e.aba, (m = new Map()));
    const lista = m.get(e.marco) ?? [];
    lista.push(e);
    m.set(e.marco, lista);
  }
  return ORDEM_ABAS.filter((a) => porAba.has(a)).map((aba) => ({
    aba,
    marcos: Array.from(porAba.get(aba)!.entries()).map(([marco, itens]) => ({
      marco,
      itens: [...itens].sort((x, y) => (x.descricao + x.detalhe).localeCompare(y.descricao + y.detalhe, "pt")),
    })),
  }));
}

/** Dias (YYYY-MM-DD) da grade de um mês, começando na segunda-feira. */
export function gradeDoMes(ano: number, mes0: number): { iso: string; doMes: boolean }[] {
  const primeiro = new Date(Date.UTC(ano, mes0, 1));
  const desloc = (primeiro.getUTCDay() + 6) % 7; // segunda = 0
  const inicio = new Date(Date.UTC(ano, mes0, 1 - desloc));
  const ultimo = new Date(Date.UTC(ano, mes0 + 1, 0));
  const total = Math.ceil((desloc + ultimo.getUTCDate()) / 7) * 7;
  const dias: { iso: string; doMes: boolean }[] = [];
  for (let i = 0; i < total; i++) {
    const d = new Date(inicio.getTime() + i * 86400000);
    dias.push({ iso: d.toISOString().slice(0, 10), doMes: d.getUTCMonth() === mes0 });
  }
  return dias;
}
