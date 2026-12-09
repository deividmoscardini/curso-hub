// Fase 12.25 — Lista de aprovadores do tenant. Malu (18/09): "mostrar
// ao solicitante quem vai aprovar, pra ele poder cobrar quando for
// urgente". Mostra membros com papel owner/aprovador + admins globais
// (que podem aprovar qualquer tenant).

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ShieldCheck, Users } from "lucide-react";
import { useT } from "@/contexts/i18n";

interface AprovadorRow {
  perfil_id: string;
  nome: string;
  email: string;
  origem: "admin_global" | "owner" | "aprovador";
}

async function buscarAprovadores(tenantId: string | null): Promise<AprovadorRow[]> {
  if (!tenantId) return [];
  // Admins globais (podem aprovar qualquer tenant).
  const { data: admins } = await supabase
    .from("perfis" as never)
    .select("id, nome, email")
    .eq("admin_global", true)
    .eq("status", "aprovado");
  // Membros do tenant com papel que pode aprovar.
  const { data: membros } = await supabase
    .from("membros" as never)
    .select("perfil_id, papel, perfis!inner(id, nome, email, status)")
    .eq("tenant_id", tenantId)
    .in("papel", ["owner", "aprovador"]);

  const map = new Map<string, AprovadorRow>();
  for (const a of (admins ?? []) as unknown as Array<{ id: string; nome: string; email: string }>) {
    if (!a.id) continue;
    map.set(a.id, { perfil_id: a.id, nome: a.nome ?? "", email: a.email ?? "", origem: "admin_global" });
  }
  for (const m of (membros ?? []) as unknown as Array<{
    perfil_id: string; papel: "owner" | "aprovador";
    perfis: { id: string; nome: string; email: string; status: string } | null;
  }>) {
    if (!m.perfis || m.perfis.status !== "aprovado") continue;
    if (map.has(m.perfil_id)) continue; // admin_global tem prioridade
    map.set(m.perfil_id, {
      perfil_id: m.perfil_id,
      nome: m.perfis.nome ?? "",
      email: m.perfis.email ?? "",
      origem: m.papel,
    });
  }
  return Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export function useAprovadoresDoTenant(tenantId: string | null) {
  return useQuery({
    queryKey: ["aprovadores", tenantId],
    queryFn: () => buscarAprovadores(tenantId),
    enabled: !!tenantId,
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Card compacto exibindo quem vai aprovar. Default: tooltip-style, 1 linha
 * com "Será aprovado por: Nome 1, Nome 2 (admin), …". Com `expandido=true`
 * mostra lista detalhada com e-mails pra o solicitante cobrar diretamente.
 */
export function AprovadoresCard({
  tenantId, expandido = false,
}: { tenantId: string | null; expandido?: boolean }) {
  const { t } = useT();
  const { data: aprovadores, isLoading } = useAprovadoresDoTenant(tenantId);
  if (isLoading || !aprovadores || aprovadores.length === 0) return null;

  const adminLabel = t("solicitacao_nova.aprovadores_admin_global") ?? "Admin global";

  if (!expandido) {
    const resumo = aprovadores.slice(0, 3).map((a) => a.nome).join(", ");
    const extra = aprovadores.length > 3 ? ` +${aprovadores.length - 3}` : "";
    return (
      <div className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs">
        <Users className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className="text-muted-foreground">
          {t("solicitacao_nova.aprovadores_sera_aprovado_por") ?? "Será aprovado por:"}
        </span>
        <span className="font-medium">{resumo}{extra}</span>
      </div>
    );
  }

  return (
    <div className="rounded-md border bg-muted/30 p-3">
      <div className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Users className="h-3.5 w-3.5" />
        {t("solicitacao_nova.aprovadores_titulo") ?? "Quem pode aprovar essa solicitação"} ({aprovadores.length})
      </div>
      <ul className="space-y-1 text-xs">
        {aprovadores.map((a) => (
          <li key={a.perfil_id} className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {a.origem === "admin_global" && (
                <ShieldCheck className="h-3 w-3 text-emerald-700 dark:text-emerald-400" aria-label={adminLabel} />
              )}
              <span className="font-medium">{a.nome || "—"}</span>
            </div>
            <a href={`mailto:${a.email}`} className="text-muted-foreground hover:text-primary hover:underline">
              {a.email}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
