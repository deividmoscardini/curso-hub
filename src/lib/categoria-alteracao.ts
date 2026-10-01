// Fase 14 — Categorizacao das solicitacoes para o relatorio de gestao.
// Baseia nos 3 recortes que a Malu/Bruna pediram: live, docente, atraso.
// Mapeamento vem dos tipos enum + payload (trocar_docente,
// combo_prorrogar_termino).

export type CategoriaAlteracao = "live" | "docente" | "atraso" | "correcao" | "novo_curso" | "reordenar" | "outras";

export const CATEGORIAS: CategoriaAlteracao[] = [
  "live", "docente", "atraso", "correcao", "novo_curso", "reordenar", "outras",
];

/**
 * Cor por categoria para gráficos. Alinhada ao Tailwind pra combinar
 * com o resto do portal. HEX pra funcionar com recharts.
 */
export const COR_CATEGORIA: Record<CategoriaAlteracao, string> = {
  live: "#0ea5e9",       // sky-500
  docente: "#8b5cf6",    // violet-500
  atraso: "#f59e0b",     // amber-500
  correcao: "#10b981",   // emerald-500
  novo_curso: "#6366f1", // indigo-500
  reordenar: "#64748b",  // slate-500
  outras: "#94a3b8",     // slate-400
};

/**
 * Mapeia tipo + payload de uma solicitação em uma única categoria.
 * Regra de prioridade:
 *   1. Qualquer solicitação com trocar_docente=true vira "docente"
 *      (mesmo que seja alterar_data_live).
 *   2. Live com combo_prorrogar_termino vira "atraso" (o impacto real
 *      pro aluno é a prorrogação, não a mudança de live).
 *   3. Caso contrario, mapeia 1-para-1 pelo tipo.
 */
export function categoriaDe(
  tipo: string,
  payload: unknown,
): CategoriaAlteracao {
  const p = (payload ?? {}) as Record<string, unknown>;
  if (p.trocar_docente === true) return "docente";
  if (tipo === "alterar_data_live" && p.combo_prorrogar_termino === true) return "atraso";
  switch (tipo) {
    case "alterar_data_live": return "live";
    case "alterar_data_termino": return "atraso";
    case "alterar_data_inicio": return "atraso";
    case "alterar_data_correcao": return "correcao";
    case "novo_curso": return "novo_curso";
    case "reordenar_carrossel": return "reordenar";
    default: return "outras";
  }
}

export function labelCategoria(c: CategoriaAlteracao, idioma: "pt" | "es"): string {
  const pt: Record<CategoriaAlteracao, string> = {
    live: "Live",
    docente: "Docente",
    atraso: "Atraso",
    correcao: "Correção",
    novo_curso: "Novo curso",
    reordenar: "Reordenar",
    outras: "Outras",
  };
  const es: Record<CategoriaAlteracao, string> = {
    live: "Live",
    docente: "Docente",
    atraso: "Atraso",
    correcao: "Corrección",
    novo_curso: "Nuevo curso",
    reordenar: "Reordenar",
    outras: "Otras",
  };
  return (idioma === "es" ? es : pt)[c];
}
