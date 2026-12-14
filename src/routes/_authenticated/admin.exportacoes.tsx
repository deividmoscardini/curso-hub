// Fase 16 — Hub de exportacoes externas. Comeca com Assist/N8N (live
// regular) e vai abrigar Liceu (Fase 17) e outros no futuro.

import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/contexts/tenant";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Download, Loader2, Zap } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/contexts/i18n";
import {
  COLUNAS_ASSIST, montarLinhaAssist, toCsv,
  type LinhaCalendario, type InfoIes,
} from "@/lib/export-assist-n8n";
import { AberturaTurmas } from "@/components/exportacoes/AberturaTurmas";

export const Route = createFileRoute("/_authenticated/admin/exportacoes")({
  head: () => ({ meta: [{ title: "Exportações — Admin" }] }),
  component: AdminExportacoesPage,
});

function hojeYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function diasAFrenteYmd(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

interface TenantRow {
  id: string;
  nome: string;
  ies_codigo: string | null;
  ies_oficial: { codigo: string; nome: string } | null;
}

interface LinhaRow {
  chave_natural: string;
  ano: number;
  tenant_id: string;
  dados: Record<string, unknown>;
}

interface SolicitacaoRow {
  tenant_id: string;
  tipo: string;
  status: string;
  aplicado_em: string | null;
  payload: Record<string, unknown>;
}

function AdminExportacoesPage() {
  const { perfil } = useTenant();
  const { t } = useT();
  const [tenantFiltro, setTenantFiltro] = useState<string>("");
  const [dataInicio, setDataInicio] = useState<string>(hojeYmd());
  const [dataFim, setDataFim] = useState<string>(diasAFrenteYmd(60));
  const [tipoLive, setTipoLive] = useState<"ambos" | "estudo_caso" | "fechamento">("ambos");

  // Lista de tenants com info da IES oficial agregada.
  const { data: tenants } = useQuery({
    queryKey: ["tenants-com-ies"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tenants")
        .select(`id, nome, ies_codigo, ies_oficial(codigo, nome)` as never);
      if (error) throw error;
      return (data ?? []) as unknown as TenantRow[];
    },
    enabled: !!perfil?.admin_global,
  });

  // Linhas do calendario pra montar o export (todas; filtra client-side).
  const { data: linhas, isLoading: carregandoLinhas } = useQuery({
    queryKey: ["calendario-linhas-exportacao", tenantFiltro],
    queryFn: async () => {
      let q = supabase
        .from("calendario_linhas" as never)
        .select("chave_natural, ano, tenant_id, dados")
        .limit(10000);
      if (tenantFiltro) q = q.eq("tenant_id", tenantFiltro);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as LinhaRow[];
    },
    enabled: !!perfil?.admin_global,
  });

  // Alteracoes de data aprovadas/aplicadas no range — pra marcar flag
  // "gatilho_alterado" nas linhas que sofreram alteracao recentemente.
  const { data: alteracoes } = useQuery({
    queryKey: ["alteracoes-recentes", dataInicio, dataFim],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("solicitacoes")
        .select(`tenant_id, tipo, status, aplicado_em, payload`)
        .in("tipo", ["alterar_data_live", "alterar_data_termino", "alterar_data_inicio"])
        .in("status", ["aprovada", "aplicada"])
        .gte("aplicado_em", `${dataInicio}T00:00:00`)
        .lte("aplicado_em", `${dataFim}T23:59:59.999`);
      if (error) throw error;
      return (data ?? []) as unknown as SolicitacaoRow[];
    },
    enabled: !!perfil?.admin_global && !!dataInicio && !!dataFim,
  });

  // Mapa chave_natural -> alterada? (dentro do range).
  const alteracoesSet = useMemo(() => {
    const s = new Set<string>();
    for (const a of alteracoes ?? []) {
      const chave = String(a.payload?.chave_natural ?? "");
      if (chave) s.add(chave);
    }
    return s;
  }, [alteracoes]);

  // Mapa tenant_id -> info IES.
  const tenantIes = useMemo(() => {
    const m = new Map<string, InfoIes>();
    for (const t of tenants ?? []) {
      m.set(t.id, {
        codigo: t.ies_oficial?.codigo ?? t.ies_codigo,
        nome: t.ies_oficial?.nome ?? t.nome,
      });
    }
    return m;
  }, [tenants]);

  // Linhas efetivas no range + tipo_live selecionado.
  const linhasPreview = useMemo(() => {
    if (!linhas) return [];
    const resultado: Array<{
      chave_natural: string;
      tipo_live: "estudo_caso" | "fechamento";
      data: string;
      codigo_turma: string;
      disciplina: string;
      curso: string;
      gatilho_alterado: boolean;
    }> = [];
    for (const row of linhas) {
      const estudo = String(row.dados["LIVE ESTUDO DE CASO (SEMANA 2)"] ?? "");
      const fechamento = String(row.dados["LIVE DE FECHAMENTO (SEMANA 3)"] ?? "");
      const codigoTurma = String(row.dados["CÓDIGO DA TURMA "] ?? row.dados["CÓDIGO DA TURMA"] ?? "");
      const disciplina = String(row.dados["DISCIPLINA"] ?? "");
      const curso = String(row.dados["CURSO"] ?? "");
      const alterada = alteracoesSet.has(row.chave_natural);
      if ((tipoLive === "ambos" || tipoLive === "estudo_caso") && estudo >= dataInicio && estudo <= dataFim) {
        resultado.push({ chave_natural: row.chave_natural, tipo_live: "estudo_caso", data: estudo, codigo_turma: codigoTurma, disciplina, curso, gatilho_alterado: alterada });
      }
      if ((tipoLive === "ambos" || tipoLive === "fechamento") && fechamento >= dataInicio && fechamento <= dataFim) {
        resultado.push({ chave_natural: row.chave_natural, tipo_live: "fechamento", data: fechamento, codigo_turma: codigoTurma, disciplina, curso, gatilho_alterado: alterada });
      }
    }
    return resultado.sort((a, b) => a.data.localeCompare(b.data));
  }, [linhas, alteracoesSet, dataInicio, dataFim, tipoLive]);

  function exportarCsv() {
    if (!linhas) return;
    const linhasMontadas: string[][] = [];
    linhasMontadas.push([...COLUNAS_ASSIST]);
    // Flag column no final pro N8N ignorar mas o operador ver.
    linhasMontadas[0].push("_gatilho_alterado");

    const porChave = new Map<string, LinhaCalendario>();
    for (const r of linhas) porChave.set(r.chave_natural, r);

    for (const prev of linhasPreview) {
      const row = porChave.get(prev.chave_natural);
      if (!row) continue;
      const ies = tenantIes.get(row.tenant_id) ?? { codigo: null, nome: null };
      const montada = montarLinhaAssist(row, prev.tipo_live, ies);
      if (!montada) continue;
      const cells = COLUNAS_ASSIST.map((c) => montada.linha[c] ?? "");
      linhasMontadas.push([...cells.map((v) => (v == null ? "" : String(v))), prev.gatilho_alterado ? "1" : "0"]);
    }

    const csv = toCsv(linhasMontadas);
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const nome = `assist-live-${dataInicio}_${dataFim}.csv`;
    const a = document.createElement("a");
    a.href = url; a.download = nome;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);

    toast.success(
      t("admin_exportacoes.export_pronto") ?? "CSV baixado",
      { description: `${linhasMontadas.length - 1} linha(s)` },
    );
  }

  const linhasSemIes = useMemo(() => {
    return (tenants ?? []).filter((t) => !t.ies_codigo && !t.ies_oficial);
  }, [tenants]);

  if (!perfil?.admin_global) {
    return (
      <Card>
        <CardContent className="pt-6 text-sm text-muted-foreground">
          {t("admin_exportacoes.so_admin") ?? "Área restrita a administradores globais."}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("admin_exportacoes.titulo") ?? "Exportações externas"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("admin_exportacoes.subtitulo") ?? "Planilhas prontas pras integrações (Assist/N8N, Liceu…)."}
        </p>
      </div>

      {linhasSemIes.length > 0 && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="pt-4 text-xs text-amber-800 dark:text-amber-300">
            {t("admin_exportacoes.aviso_sem_ies") ?? "Alguns tenants não têm IES oficial vinculada — vão exportar com código vazio. Edite em /admin/ies."}
            <ul className="mt-1 list-disc pl-5">
              {linhasSemIes.map((t) => <li key={t.id}>{t.nome}</li>)}
            </ul>
          </CardContent>
        </Card>
      )}

      <AberturaTurmas tenants={(tenants ?? []).map((tn) => ({ id: tn.id, nome: tn.nome }))} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Zap className="h-4 w-4 text-sky-600" />
            {t("admin_exportacoes.assist_titulo") ?? "Assist / N8N — Live regular"}
          </CardTitle>
          <CardDescription>
            {t("admin_exportacoes.assist_desc") ?? "30 colunas no formato que o N8N importa. Uma linha por live (Estudo de caso ou Fechamento). Marca com _gatilho_alterado=1 quando a data foi alterada por solicitação no mesmo período."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                {t("admin_exportacoes.instituicao") ?? "Instituição"}
              </label>
              <Select value={tenantFiltro || "todas"} onValueChange={(v) => setTenantFiltro(v === "todas" ? "" : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">{t("admin_exportacoes.todas") ?? "Todas"}</SelectItem>
                  {(tenants ?? []).map((tn) => (
                    <SelectItem key={tn.id} value={tn.id}>{tn.nome}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                {t("admin_exportacoes.tipo_live") ?? "Tipo de live"}
              </label>
              <Select value={tipoLive} onValueChange={(v) => setTipoLive(v as typeof tipoLive)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ambos">{t("admin_exportacoes.ambos") ?? "Ambos"}</SelectItem>
                  <SelectItem value="estudo_caso">{t("admin_exportacoes.estudo_caso") ?? "Estudo de caso"}</SelectItem>
                  <SelectItem value="fechamento">{t("admin_exportacoes.fechamento") ?? "Fechamento"}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                {t("admin_exportacoes.de") ?? "De"}
              </label>
              <Input type="date" value={dataInicio} max={dataFim} onChange={(e) => setDataInicio(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                {t("admin_exportacoes.ate") ?? "Até"}
              </label>
              <Input type="date" value={dataFim} min={dataInicio} onChange={(e) => setDataFim(e.target.value)} />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div className="text-sm">
              <span className="font-semibold">{linhasPreview.length}</span>{" "}
              <span className="text-muted-foreground">{t("admin_exportacoes.linhas_prontas") ?? "linha(s) prontas no range"}</span>
              {linhasPreview.some((p) => p.gatilho_alterado) && (
                <span className="ml-2 inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-0.5 text-xs text-amber-800 dark:text-amber-300">
                  <Zap className="h-3 w-3" />
                  {linhasPreview.filter((p) => p.gatilho_alterado).length}{" "}
                  {t("admin_exportacoes.com_gatilho_alterado") ?? "com data alterada"}
                </span>
              )}
            </div>
            <Button onClick={exportarCsv} disabled={linhasPreview.length === 0 || carregandoLinhas}>
              {carregandoLinhas ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              {t("admin_exportacoes.exportar") ?? "Exportar CSV"}
            </Button>
          </div>

          {/* Preview das 10 primeiras */}
          {linhasPreview.length > 0 && (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-left uppercase text-muted-foreground">
                  <tr>
                    <th className="p-2">{t("admin_exportacoes.col_data") ?? "Data"}</th>
                    <th className="p-2">{t("admin_exportacoes.col_comunicacao") ?? "Comunicação"}</th>
                    <th className="p-2">{t("admin_exportacoes.col_turma") ?? "Turma"}</th>
                    <th className="p-2">{t("admin_exportacoes.col_disciplina") ?? "Disciplina"}</th>
                    <th className="p-2">{t("admin_exportacoes.col_curso") ?? "Curso"}</th>
                    <th className="p-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {linhasPreview.slice(0, 10).map((p, i) => (
                    <tr key={`${p.chave_natural}:${p.tipo_live}:${i}`} className="border-t">
                      <td className="p-2 font-mono">{p.data}</td>
                      <td className="p-2">{p.tipo_live === "estudo_caso" ? "Estudo de caso" : "Fechamento"}</td>
                      <td className="p-2 font-mono text-[10px]">{p.codigo_turma}</td>
                      <td className="p-2">{p.disciplina}</td>
                      <td className="p-2 text-muted-foreground">{p.curso}</td>
                      <td className="p-2">
                        {p.gatilho_alterado && (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400" title="Data alterada por solicitação no período">
                            <Zap className="h-3 w-3" />
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {linhasPreview.length > 10 && (
                <div className="p-2 text-center text-[11px] text-muted-foreground">
                  … +{linhasPreview.length - 10} {t("admin_exportacoes.mais_linhas") ?? "linha(s)"}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
