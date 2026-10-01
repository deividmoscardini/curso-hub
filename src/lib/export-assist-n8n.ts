// Fase 16 — Exportacao Assist/N8N para live regular.
// Pedido Rodrigo + Malu (18/09): planilha pronta pra subir no N8N com
// colunas e ordem exigidas pelo Assist. Comeca pela live regular; os
// 3 mailing_keys do template (live / live_neuro / live_neuro_hsm) usam
// "live" como default enquanto a regra de desambiguacao nao esta
// definida pela area.

export const COLUNAS_ASSIST = [
  "assi_ies", "assi_ies_name", "assi_mailing_key",
  "assi_communication_type", "assi_communication_name",
  "assi_course_id", "assi_course_name",
  "assi_discipline_id", "assi_discipline_name",
  "assi_class_id",
  "assi_date", "assi_where",
  "assivar_text_1", "assivar_text_2", "assivar_text_3",
  "assivar_text_4", "assivar_text_5", "assivar_text_6",
  "assivar_text_7", "assivar_text_8", "assivar_text_9",
  "assivar_int_1", "assivar_int_2", "assivar_int_3",
  "assivar_int_4", "assivar_int_5", "assivar_int_6",
  "assivar_int_7", "assivar_int_8", "assivar_int_9",
] as const;

export type ColunaAssist = typeof COLUNAS_ASSIST[number];

/**
 * Shape de uma linha do calendario que a montagem precisa. Reusa os
 * nomes de coluna que ja vem do calendario_linhas.dados (jsonb).
 */
export interface LinhaCalendario {
  chave_natural: string;
  ano: number;
  tenant_id: string;
  dados: Record<string, unknown>;
}

export interface InfoIes {
  codigo: string | null;
  nome: string | null;
}

export interface LinhaAssist {
  // Chaves identificadoras pra flag "gatilho mudou" calcular (comparar
  // com a solicitacao aplicada no range).
  chave_natural: string;
  tipo_live: "estudo_caso" | "fechamento";
  // Colunas do CSV (ordenadas por COLUNAS_ASSIST)
  linha: Record<ColunaAssist, string | number | null>;
  // Flag opcional: true quando o gatilho de dias mudou por conta de uma
  // alteracao de data recente. Usado pra marcar linhas no CSV.
  gatilho_alterado?: boolean;
}

const COL_DATA_ESTUDO = "LIVE ESTUDO DE CASO (SEMANA 2)";
const COL_DATA_FECHAMENTO = "LIVE DE FECHAMENTO (SEMANA 3)";

function s(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

/**
 * Converte "YYYY-MM-DD" em "M/D/YY" (formato do template N8N — ex:
 * "9/29/26"). Dates ISO ou nulas devolvem string vazia.
 */
export function formatarDataAssist(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "";
  const yy = String(y).slice(-2);
  return `${m}/${d}/${yy}`;
}

/**
 * Extrai o codigo da disciplina do campo CÓDIGO DA TURMA. Formato
 * esperado: "31130010238_20260_01" -> codigo_disciplina = "31130010238".
 */
export function extrairCodigoDisciplina(codigoTurma: string): string {
  if (!codigoTurma) return "";
  const [cod] = codigoTurma.split("_");
  return cod ?? "";
}

/**
 * Monta uma linha N8N para um dos 2 marcos de live. Devolve objeto com
 * as 30 colunas na ordem oficial (algumas podem ficar vazias).
 */
export function montarLinhaAssist(
  linha: LinhaCalendario,
  tipoLive: "estudo_caso" | "fechamento",
  ies: InfoIes,
  mailingKey: string = "live",
): LinhaAssist | null {
  const d = linha.dados;
  const dataLive = s(d[tipoLive === "estudo_caso" ? COL_DATA_ESTUDO : COL_DATA_FECHAMENTO]);
  if (!dataLive) return null; // sem data -> sem linha

  const codigoTurma = s(d["CÓDIGO DA TURMA "] ?? d["CÓDIGO DA TURMA"]);
  const codigoDisciplina = extrairCodigoDisciplina(codigoTurma);
  const codigoCurso = s(d["CÓD CURSO"]);
  const curso = s(d["CURSO"]);
  const disciplina = s(d["DISCIPLINA"]);

  const assiIes = ies.codigo ?? "";
  const assiCourseId = assiIes && codigoCurso ? `${assiIes}-${codigoCurso.replace(`${assiIes}-`, "")}` : codigoCurso;

  // Monta objeto com todas as 30 colunas pra garantir ordem canonica.
  const colunas: Record<ColunaAssist, string | number | null> = {} as Record<ColunaAssist, string | number | null>;
  for (const c of COLUNAS_ASSIST) colunas[c] = "";
  colunas.assi_ies = assiIes;
  colunas.assi_ies_name = ies.nome ?? "";
  colunas.assi_mailing_key = mailingKey;
  colunas.assi_communication_type = "";
  colunas.assi_communication_name = tipoLive === "estudo_caso" ? "Estudo de caso" : "Fechamento";
  colunas.assi_course_id = assiCourseId;
  colunas.assi_course_name = curso;
  colunas.assi_discipline_id = codigoDisciplina;
  colunas.assi_discipline_name = disciplina;
  colunas.assi_class_id = codigoTurma;
  colunas.assi_date = formatarDataAssist(dataLive);
  colunas.assi_where = "";

  return {
    chave_natural: linha.chave_natural,
    tipo_live: tipoLive,
    linha: colunas,
  };
}

/**
 * Serializa matriz como CSV RFC-4180. Primeira linha deve ser header.
 */
export function toCsv(linhas: (string | number | null)[][]): string {
  return linhas.map((l) => l.map(csvEscape).join(",")).join("\r\n");
}

function csvEscape(v: string | number | null): string {
  const s = v == null ? "" : String(v);
  if (/[,"\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
