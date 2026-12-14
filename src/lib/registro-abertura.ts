// Fase 19 — Fila de Abertura de turmas: insumo para o Registro Acadêmico
// criar turmas/disciplinas no sistema acadêmico. Gera o mesmo arquivo do
// "PROC ABERTURA DE TURMAS POS" (separador ";", datas dd/mm/aaaa,
// Windows-1252). Uma linha por par turma × curso.
//
// Regras confirmadas com a área (14/12/2026):
//   CURRICULO        → campo novo por oferta (curriculos_oferta), preenchido à mão
//   TIPO             → tipo do curso: pós-graduação = POS; demais = EXTENSAO
//   TRIMESTRE        → sempre 1
//   DT_LIMITE_ENTURMA→ DT_FIM − 1 dia
//   GRUPO_ENTRADA    → vazio
//   SIT_TURMA        → Aberta; QTD_ALUNOS → 99999
//   ANO / SEMESTRE   → lidos do código da turma (…_20270_… → 2027 / 0)
//   DISCIPLINA       → prefixo do código da turma (antes do "_")

export const COLUNAS_REGISTRO = [
  "DISCIPLINA", "NOME_DISCIPLINA", "TURMA", "SIT_TURMA", "ANO", "SEMESTRE",
  "CURSO", "NOME", "CURRICULO", "TIPO", "TRIMESTRE", "DT_INICIO", "DT_FIM",
  "DT_LIMITE_ENTURMA", "QTD_ALUNOS", "GRUPO_ENTRADA",
] as const;

export type TipoCursoPortal = "pos_graduacao" | "curso_livre" | "gmp" | "diplomado";

export function tipoRegistro(tipo: TipoCursoPortal | string | null | undefined): string {
  return tipo === "pos_graduacao" ? "POS" : "EXTENSAO";
}

export interface LinhaFonte {
  tenant_id: string;
  ano: number;
  curso_id: string | null;
  dados: Record<string, unknown>;
}

export interface Enviada {
  turma: string;
  cod_curso: string;
  dt_inicio: string | null;
  dt_fim: string | null;
  curriculo: string | null;
  tipo: string | null;
  enviado_em: string;
}

export type StatusFila = "nova" | "alterada" | "enviada" | "falta_codigo";

export interface ItemFila {
  chave: string; // tenant|turma|curso
  tenantId: string;
  turma: string | null;
  codDisciplina: string | null;
  nomeDisciplina: string;
  codCurso: string;
  nomeCurso: string;
  entrada: string;
  anoOferta: number;
  dtInicio: string | null; // YYYY-MM-DD
  dtFim: string | null;
  tipo: string;
  curriculo: string | null;
  status: StatusFila;
  /** O que mudou desde o envio (só em "alterada"). */
  mudancas: { campo: string; de: string | null; para: string | null }[];
  enviadoEm: string | null;
}

function txt(v: unknown): string {
  return v == null ? "" : String(v).trim();
}

/** Primeiro valor não vazio entre as chaves (formato planilha e formato do portal). */
function campo(d: Record<string, unknown>, ...chaves: string[]): string {
  for (const c of chaves) {
    const v = txt(d[c]);
    if (v) return v;
  }
  return "";
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
function data(v: string): string | null {
  return ISO.test(v) ? v : null;
}

export function lerLinha(l: LinhaFonte) {
  const d = l.dados ?? {};
  const turma = campo(d, "CÓDIGO DA TURMA ", "CÓDIGO DA TURMA", "codigoTurma") || null;
  const codCurso = campo(d, "CÓD CURSO", "codCurso");
  return {
    turma,
    codDisciplina: turma ? turma.split("_")[0] : campo(d, "codigoDisciplina") || null,
    nomeDisciplina: campo(d, "DISCIPLINA", "disciplina"),
    codCurso,
    nomeCurso: campo(d, "CURSO", "curso"),
    entrada: campo(d, "ENTRADA CAPTAÇÃO", "entrada"),
    dtInicio: data(campo(d, "DATA  INÍCIO", "DATA INÍCIO", "dataInicio")),
    dtFim: data(campo(d, "DATA FIM ", "DATA FIM", "dataFim")),
  };
}

export function chaveCurriculo(tenantId: string, codCurso: string, ano: number, entrada: string) {
  return `${tenantId}|${codCurso}|${ano}|${entrada}`;
}

/**
 * Monta a fila: um item por par turma × curso (linhas sem código de turma
 * entram uma a uma como "falta_codigo"). Status comparando com o último
 * envio: datas, currículo e tipo.
 */
export function montarFila(
  linhas: LinhaFonte[],
  tipoPorCursoId: Map<string, string>,
  curriculos: Map<string, string>,
  enviadas: Map<string, Enviada>,
): ItemFila[] {
  const porChave = new Map<string, ItemFila>();
  let semCodigo = 0;
  for (const l of linhas) {
    const r = lerLinha(l);
    if (!r.codCurso) continue;
    const tipo = tipoRegistro(l.curso_id ? tipoPorCursoId.get(l.curso_id) : null);
    const curriculo = curriculos.get(chaveCurriculo(l.tenant_id, r.codCurso, l.ano, r.entrada)) ?? null;
    const chave = r.turma ? `${l.tenant_id}|${r.turma}|${r.codCurso}` : `${l.tenant_id}|sem-codigo-${semCodigo++}`;
    const existente = porChave.get(chave);
    if (existente) {
      // Par repetido: fica com o período mais amplo.
      if (r.dtInicio && (!existente.dtInicio || r.dtInicio < existente.dtInicio)) existente.dtInicio = r.dtInicio;
      if (r.dtFim && (!existente.dtFim || r.dtFim > existente.dtFim)) existente.dtFim = r.dtFim;
      continue;
    }
    porChave.set(chave, {
      chave,
      tenantId: l.tenant_id,
      turma: r.turma,
      codDisciplina: r.codDisciplina,
      nomeDisciplina: r.nomeDisciplina,
      codCurso: r.codCurso,
      nomeCurso: r.nomeCurso,
      entrada: r.entrada,
      anoOferta: l.ano,
      dtInicio: r.dtInicio,
      dtFim: r.dtFim,
      tipo,
      curriculo,
      status: "nova",
      mudancas: [],
      enviadoEm: null,
    });
  }

  for (const item of porChave.values()) {
    if (!item.turma) {
      item.status = "falta_codigo";
      continue;
    }
    const env = enviadas.get(`${item.tenantId}|${item.turma}|${item.codCurso}`);
    if (!env) continue;
    item.enviadoEm = env.enviado_em;
    const comparar: [string, string | null, string | null][] = [
      ["Início", env.dt_inicio, item.dtInicio],
      ["Fim", env.dt_fim, item.dtFim],
      ["Currículo", env.curriculo, item.curriculo],
      ["Tipo", env.tipo, item.tipo],
    ];
    // Marcação de "já enviada" sem arquivo não guarda currículo/tipo: não
    // conta como mudança.
    item.mudancas = comparar
      .filter(([c, de, para]) => !((c === "Currículo" || c === "Tipo") && de == null))
      .filter(([, de, para]) => (de ?? null) !== (para ?? null))
      .map(([c, de, para]) => ({ campo: c, de, para }));
    item.status = item.mudancas.length > 0 ? "alterada" : "enviada";
  }

  return Array.from(porChave.values()).sort(
    (a, b) =>
      (a.dtInicio ?? "9999").localeCompare(b.dtInicio ?? "9999") ||
      (a.turma ?? "").localeCompare(b.turma ?? "") ||
      a.codCurso.localeCompare(b.codCurso),
  );
}

/** Motivo que impede o item de ir no arquivo, ou null se está pronto. */
export function pendencia(item: ItemFila): string | null {
  if (!item.turma) return "Falta o código da turma";
  if (!/^\d+_\d{5}_\d+$/.test(item.turma)) return "Código de turma fora do padrão";
  if (!item.dtInicio || !item.dtFim) return "Falta data de início ou fim";
  if (!item.curriculo) return "Falta o currículo da oferta";
  return null;
}

export function dataBr(iso: string | null): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export function menosUmDia(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function linhaRegistro(item: ItemFila): string[] {
  const turma = item.turma ?? "";
  const periodo = turma.split("_")[1] ?? ""; // "20270"
  return [
    turma.split("_")[0] ?? "",
    item.nomeDisciplina,
    turma,
    "Aberta",
    periodo.slice(0, 4),
    periodo.slice(4) || "0",
    item.codCurso,
    item.nomeCurso,
    item.curriculo ?? "",
    item.tipo,
    "1",
    dataBr(item.dtInicio),
    dataBr(item.dtFim),
    item.dtFim ? dataBr(menosUmDia(item.dtFim)) : "",
    "99999",
    "",
  ];
}

function celula(v: string): string {
  return /[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function csvRegistro(itens: ItemFila[]): string {
  const linhas = [COLUNAS_REGISTRO.join(";"), ...itens.map((i) => linhaRegistro(i).map(celula).join(";"))];
  return linhas.join("\r\n") + "\r\n";
}

// Windows-1252: igual ao Latin-1, exceto 0x80–0x9F.
const CP1252_EXTRA: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88,
  "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93,
  "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b,
  "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};

/** Codifica em Windows-1252 (o que o arquivo do Registro usa). Caractere sem equivalente vira "?". */
export function paraWindows1252(texto: string): Uint8Array {
  const out = new Uint8Array(texto.length);
  let n = 0;
  for (const ch of texto.normalize("NFC")) {
    const cp = ch.codePointAt(0)!;
    if (cp < 0x80 || (cp >= 0xa0 && cp <= 0xff)) out[n++] = cp;
    else out[n++] = CP1252_EXTRA[ch] ?? 0x3f;
  }
  return out.slice(0, n);
}

export function nomeArquivoRegistro(hojeIso: string): string {
  return `PROC ABERTURA DE TURMAS POS - ${hojeIso}.csv`;
}
