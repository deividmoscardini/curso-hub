// Fase 12.28 — Numero de protocolo derivado do UUID da solicitacao.
// Bruna (18/09): "e-mail com numero de protocolo quando a solicitacao e
// aberta, como no Freshdesk". Enquanto o envio real de email nao
// existe (Fase 13 pendente), ja exibimos o protocolo em tela — o
// solicitante tem como citar o pedido quando for cobrar manualmente.

/**
 * Formata UUID como "SOL-XXXXXXXX" (8 chars hex em maiusculo).
 * Deriva do uuid — nao exige coluna nova no banco. Comprimento
 * garante 2^32 combinacoes, suficiente mesmo pra milhares de pedidos.
 */
export function protocoloDe(id: string | null | undefined): string {
  if (!id) return "—";
  const hex = id.replace(/-/g, "").slice(0, 8).toUpperCase();
  return `SOL-${hex}`;
}
