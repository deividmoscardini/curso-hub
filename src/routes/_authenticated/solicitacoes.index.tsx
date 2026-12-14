import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTenant, nomeDoProduto } from "@/contexts/tenant";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Inbox } from "lucide-react";
import { useT } from "@/contexts/i18n";
import { formatarDataHora } from "@/lib/formatar-data";
import { labelTipoSolicitacao } from "@/lib/tipo-solicitacao-labels";
import { resumirSolicitacao } from "@/lib/resumir-solicitacao";
import { protocoloDe } from "@/lib/protocolo";

export const Route = createFileRoute("/_authenticated/solicitacoes/")({
  head: () => ({ meta: [{ title: "Solicitações — Calendário +A" }] }),
  component: SolicitacoesListaPage,
});

interface SolicitacaoRow {
  id: string;
  tenant_id: string;
  tipo: string;
  aba: string | null;
  ano: number | null;
  status: string;
  criado_em: string;
  solicitante_id: string;
  payload: unknown;
  solicitante: { nome: string; email: string } | null;
}

const STATUS_CLS: Record<string, string> = {
  pendente: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  em_revisao: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  aprovada: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  aplicada: "bg-emerald-600/20 text-emerald-800 dark:text-emerald-300",
  rejeitada: "bg-rose-500/10 text-rose-700 dark:text-rose-400",
  devolvida: "bg-slate-500/10 text-slate-700 dark:text-slate-400",
};

// Fase 12.26 — agrupamento de status em 3 baldes que fazem sentido pro solicitante.
type AbaStatus = "todos" | "abertos" | "aprovados" | "reprovados";
const STATUS_POR_ABA: Record<Exclude<AbaStatus, "todos">, string[]> = {
  abertos: ["pendente", "em_revisao", "devolvida"],
  aprovados: ["aprovada", "aplicada"],
  reprovados: ["rejeitada"],
};

function SolicitacoesListaPage() {
  const { tenantIds, tenants, perfil, papel } = useTenant();
  const variosProdutos = tenantIds.length > 1;
  const { t, idioma } = useT();
  const [aba, setAba] = useState<AbaStatus>("todos");
  // Fase 12.26 — Deivid (18/09): "painel para o usuário consultar os
  // próprios pedidos". Default = meus; admin/owner/aprovador podem
  // alternar pra ver todos do tenant.
  const [escopo, setEscopo] = useState<"meus" | "tenant">("meus");

  const podeVerTodos = perfil?.admin_global ||
    papel === "owner" || papel === "aprovador" || papel === "editor";

  const STATUS_LABEL_LOCAL: Record<string, string> = {
    pendente: t("solicitacao_detalhe.status_pendente"),
    em_revisao: t("solicitacao_detalhe.status_pendente"),
    aprovada: t("solicitacao_detalhe.status_aprovada"),
    aplicada: t("solicitacao_detalhe.status_aplicada"),
    rejeitada: t("solicitacao_detalhe.status_rejeitada"),
    devolvida: t("solicitacao_detalhe.status_devolvida"),
  };

  const efetivoEscopo: "meus" | "tenant" = podeVerTodos ? escopo : "meus";

  const { data: solicitacoes } = useQuery({
    queryKey: ["solicitacoes-lista", tenantIds.join(","), perfil?.id, efetivoEscopo],
    queryFn: async () => {
      let q = supabase
        .from("solicitacoes")
        .select(`id, tenant_id, tipo, aba, ano, status, criado_em, solicitante_id, payload, solicitante:solicitante_id(nome, email)`)
        .order("criado_em", { ascending: false })
        .limit(400);
      if (tenantIds.length > 0) q = q.in("tenant_id", tenantIds);
      if (efetivoEscopo === "meus" && perfil?.id) q = q.eq("solicitante_id", perfil.id);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as SolicitacaoRow[];
    },
    enabled: !!perfil?.id,
  });

  // Fase 12.26 — contadores por aba (sempre mostra todos os baldes).
  const contadores = useMemo(() => {
    const base = solicitacoes ?? [];
    return {
      todos: base.length,
      abertos: base.filter((s) => STATUS_POR_ABA.abertos.includes(s.status)).length,
      aprovados: base.filter((s) => STATUS_POR_ABA.aprovados.includes(s.status)).length,
      reprovados: base.filter((s) => STATUS_POR_ABA.reprovados.includes(s.status)).length,
    };
  }, [solicitacoes]);

  const filtradas = useMemo(() => {
    const base = solicitacoes ?? [];
    if (aba === "todos") return base;
    return base.filter((s) => STATUS_POR_ABA[aba].includes(s.status));
  }, [solicitacoes, aba]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("solicitacoes_lista.titulo")}</h1>
          <p className="text-sm text-muted-foreground">{t("solicitacoes_lista.subtitulo")}</p>
        </div>
        <Button asChild>
          <Link to="/solicitacoes/nova">
            <Plus className="mr-2 h-4 w-4" />{t("solicitacoes_lista.nova")}
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={aba} onValueChange={(v) => setAba(v as AbaStatus)}>
          <TabsList>
            <TabsTrigger value="todos">
              {t("solicitacoes_lista.aba_todos")} ({contadores.todos})
            </TabsTrigger>
            <TabsTrigger value="abertos">
              {t("solicitacoes_lista.aba_abertos")} ({contadores.abertos})
            </TabsTrigger>
            <TabsTrigger value="aprovados">
              {t("solicitacoes_lista.aba_aprovados")} ({contadores.aprovados})
            </TabsTrigger>
            <TabsTrigger value="reprovados">
              {t("solicitacoes_lista.aba_reprovados")} ({contadores.reprovados})
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {podeVerTodos && (
          <div className="inline-flex overflow-hidden rounded-md border text-xs">
            <button
              type="button"
              onClick={() => setEscopo("meus")}
              className={`px-3 py-1.5 ${escopo === "meus" ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}
            >
              {t("solicitacoes_lista.escopo_meus")}
            </button>
            <button
              type="button"
              onClick={() => setEscopo("tenant")}
              className={`border-l px-3 py-1.5 ${escopo === "tenant" ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}
            >
              {t("solicitacoes_lista.escopo_tenant")}
            </button>
          </div>
        )}
      </div>

      {filtradas.length === 0 ? (
        <Card><CardContent className="pt-6 text-center text-sm text-muted-foreground">
          <Inbox className="mx-auto mb-2 h-8 w-8 opacity-50" />
          {t("solicitacoes_lista.sem_solicitacoes")}
        </CardContent></Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="p-2">{t("solicitacoes_lista.coluna_protocolo")}</th>
                    <th className="p-2">{t("solicitacoes_lista.coluna_criada")}</th>
                    {variosProdutos && <th className="p-2">{t("produtos_filtro.coluna")}</th>}
                    <th className="p-2">{t("admin_solicitacoes.coluna_solicitante")}</th>
                    <th className="p-2">{t("solicitacoes_lista.coluna_tipo")}</th>
                    <th className="p-2">{t("solicitacoes_lista.coluna_resumo")}</th>
                    <th className="p-2">{t("calendario.ano")}</th>
                    <th className="p-2">{t("solicitacoes_lista.coluna_status")}</th>
                    <th className="p-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {filtradas.map((s) => (
                    <tr key={s.id} className="border-t hover:bg-muted/20">
                      <td className="p-2 font-mono text-xs text-muted-foreground">{protocoloDe(s.id)}</td>
                      <td className="p-2 text-xs">{formatarDataHora(s.criado_em, idioma)}</td>
                      {variosProdutos && <td className="p-2 text-xs">{nomeDoProduto(tenants, s.tenant_id)}</td>}
                      <td className="p-2 text-xs">{s.solicitante?.nome ?? "—"}</td>
                      <td className="p-2 text-xs">{labelTipoSolicitacao(s.tipo, idioma)}</td>
                      <td className="p-2 text-xs text-muted-foreground">{resumirSolicitacao(s, idioma)}</td>
                      <td className="p-2 text-xs">{s.ano ?? "—"}</td>
                      <td className="p-2">
                        <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${STATUS_CLS[s.status] ?? ""}`}>
                          {STATUS_LABEL_LOCAL[s.status] ?? s.status}
                        </span>
                      </td>
                      <td className="p-2 text-right">
                        <Button asChild size="sm" variant="ghost">
                          <Link to="/solicitacoes/$id" params={{ id: s.id }}>{t("admin_solicitacoes.ver")}</Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
