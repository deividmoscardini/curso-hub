// Fase 14 — Detalhamento do que mudou em cada solicitacao, pra o CSV
// exportado do relatorio dar transparencia por linha (campo, valor
// anterior, valor novo, observacoes). Puro, nao depende de i18n no
// retorno porque o cabecalho das colunas ja vem localizado no caller.

import { formatarData, type Idioma } from "./formatar-data";
import { labelColuna } from "./colunas-calendario";

export interface DetalhamentoMudanca {
  campo: string;        // "Live", "Término", "Correção", "Início", "Novo curso", "Ordem"…
  valorAnterior: string; // "25/09/2026" ou "—"
  valorNovo: string;     // "30/09/2026"
  observacoes: string;   // "Prorrogação junto; troca de docente: Ana Costa"
}

interface SolicitacaoInput {
  tipo: string;
  payload?: unknown;
}

function s(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

/**
 * Extrai um detalhamento legível por humanos do que mudou. Resultado é
 * puro string — fácil de injetar em CSV, PDF, email ou tela. Nunca
 * lança: payload desconhecido retorna "—" nos 4 campos.
 */
export function detalharMudanca(
  sol: SolicitacaoInput,
  idioma: Idioma = "pt",
): DetalhamentoMudanca {
  const p = (sol.payload ?? {}) as Record<string, unknown>;
  const vazio: DetalhamentoMudanca = {
    campo: "—", valorAnterior: "—", valorNovo: "—", observacoes: "",
  };

  // Alteracoes de data — todas tem o mesmo shape (campo, nova_data,
  // data_anterior opcional).
  if (
    sol.tipo === "alterar_data_live" ||
    sol.tipo === "alterar_data_termino" ||
    sol.tipo === "alterar_data_correcao" ||
    sol.tipo === "alterar_data_inicio"
  ) {
    const campoRaw = s(p.campo);
    const campo = campoRaw ? labelColuna(campoRaw) : rotuloTipoCurto(sol.tipo, idioma);
    const anterior = s(p.data_anterior) || s((p.linha_atual as Record<string, unknown>)?.[campoRaw]) || "";
    const nova = s(p.nova_data);
    const obs: string[] = [];
    if (p.combo_prorrogar_termino === true) {
      const novoTermino = formatarData(s(p.novo_termino_disciplina), idioma);
      obs.push(idioma === "es"
        ? `Prórroga del término hasta ${novoTermino}`
        : `Prorrogação do término até ${novoTermino}`);
    }
    if (p.trocar_docente === true) {
      const nd = (p.novo_docente as Record<string, unknown>) ?? {};
      const nome = s(nd.nome);
      obs.push(idioma === "es"
        ? `Cambio de docente${nome ? `: ${nome}` : ""}`
        : `Troca de docente${nome ? `: ${nome}` : ""}`);
    }
    if (p.propagar_seguintes === true) {
      obs.push(idioma === "es"
        ? "Propaga a disciplinas siguientes"
        : "Propaga para disciplinas seguintes");
    }
    const motivo = s(p.motivo);
    if (motivo) obs.push(`${idioma === "es" ? "Motivo" : "Motivo"}: ${motivo}`);
    return {
      campo,
      valorAnterior: anterior ? formatarData(anterior, idioma) : "—",
      valorNovo: nova ? formatarData(nova, idioma) : "—",
      observacoes: obs.join(" · "),
    };
  }

  if (sol.tipo === "novo_curso") {
    const nome = s(p.nome) || s((p.curso_master as Record<string, unknown>)?.curso);
    const sigla = s(p.sigla) || s((p.curso_master as Record<string, unknown>)?.sigla);
    const n = Array.isArray(p.disciplinas) ? p.disciplinas.length : 0;
    return {
      campo: idioma === "es" ? "Nuevo curso" : "Novo curso",
      valorAnterior: "—",
      valorNovo: [sigla, nome].filter(Boolean).join(" · ") || "—",
      observacoes: n > 0 ? `${n} ${idioma === "es" ? "disciplinas" : "disciplinas"}` : "",
    };
  }

  if (sol.tipo === "reordenar_carrossel") {
    const nova = Array.isArray(p.nova_ordem) ? (p.nova_ordem as unknown[]).map(String) : [];
    const antiga = Array.isArray(p.ordem_atual) ? (p.ordem_atual as unknown[]).map(String) : [];
    return {
      campo: idioma === "es" ? "Orden del carrusel" : "Ordem do carrossel",
      valorAnterior: antiga.join(" → ") || "—",
      valorNovo: nova.join(" → ") || "—",
      observacoes: "",
    };
  }

  return vazio;
}

function rotuloTipoCurto(tipo: string, idioma: Idioma): string {
  if (idioma === "es") {
    if (tipo === "alterar_data_live") return "Live";
    if (tipo === "alterar_data_termino") return "Término";
    if (tipo === "alterar_data_correcao") return "Corrección";
    if (tipo === "alterar_data_inicio") return "Inicio";
  }
  if (tipo === "alterar_data_live") return "Live";
  if (tipo === "alterar_data_termino") return "Término";
  if (tipo === "alterar_data_correcao") return "Correção";
  if (tipo === "alterar_data_inicio") return "Início";
  return tipo;
}
