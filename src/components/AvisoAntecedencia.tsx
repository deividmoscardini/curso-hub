// Fase 12.27 — Malu (18/09): "se o pedido for aberto com menos de 24h,
// mostrar um aviso de que as comunicações podem não sair a tempo".
// Decisão do user: só aviso, não bloqueio ("fica para uma versão futura"
// = por enquanto não bloqueia). Aparece em qualquer form de alteração de
// data cuja nova_data cai dentro de 24h a partir de agora.

import { AlertTriangle } from "lucide-react";
import { useT } from "@/contexts/i18n";

const UM_DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Retorna true quando a data (ISO yyyy-mm-dd) é anterior ou igual a 24h a
 * partir de agora. Compara no horário local do browser (meio-dia) pra
 * ignorar efeitos de timezone na borda do dia.
 */
function dentroDe24h(dataIso: string | null | undefined): boolean {
  if (!dataIso) return false;
  const [y, m, d] = dataIso.split("-").map(Number);
  if (!y || !m || !d) return false;
  const alvo = new Date(y, m - 1, d, 12, 0, 0, 0).getTime();
  const agora = Date.now();
  return alvo - agora <= UM_DIA_MS;
}

export function AvisoAntecedencia({ data }: { data: string | null | undefined }) {
  const { t } = useT();
  if (!dentroDe24h(data)) return null;
  return (
    <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <div className="font-semibold">
          {t("solicitacao_nova.antecedencia_titulo") ?? "Prazo apertado"}
        </div>
        <div className="mt-0.5">
          {t("solicitacao_nova.antecedencia_desc") ??
            "A data solicitada é em menos de 24h. As comunicações automáticas (e-mail, aviso no app) podem não sair a tempo. Vale avisar os alunos por outro canal."}
        </div>
      </div>
    </div>
  );
}
