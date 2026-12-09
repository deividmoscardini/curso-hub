// Fase 14 — Relatorio de gestao de alteracoes.
// Pedido do user (01/10/2026): "quantidade por mes, por instituicao e
// por tipo (live, docente, atraso)". Dashboard admin-only (cross-tenant).

import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/contexts/tenant";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, PieChart, Pie, Cell,
} from "recharts";
import { Download } from "lucide-react";
import { useT } from "@/contexts/i18n";
import {
  categoriaDe, labelCategoria, COR_CATEGORIA, CATEGORIAS,
  type CategoriaAlteracao,
} from "@/lib/categoria-alteracao";
import { detalharMudanca } from "@/lib/detalhar-mudanca";
import { labelTipoSolicitacao } from "@/lib/tipo-solicitacao-labels";
import { protocoloDe } from "@/lib/protocolo";
import { formatarDataHora } from "@/lib/formatar-data";

export const Route = createFileRoute("/_authenticated/admin/relatorios")({
  head: () => ({ meta: [{ title: "Relatórios — Admin" }] }),
  component: AdminRelatoriosPage,
});

interface Row {
  id: string;
  tenant_id: string;
  solicitante_id: string | null;
  tipo: string;
  status: string;
  criado_em: string;
  aprovado_em: string | null;
  payload: unknown;
  tenants: { nome: string } | null;
  solicitante: { nome: string; email: string } | null;
}

type Periodo = "3m" | "6m" | "12m" | "ano" | "custom";

function toIsoDoDiaLocal(dataYmd: string, fimDoDia = false): string {
  const [y, m, d] = dataYmd.split("-").map(Number);
  if (!y || !m || !d) return "";
  const dt = fimDoDia
    ? new Date(y, m - 1, d, 23, 59, 59, 999)
    : new Date(y, m - 1, d, 0, 0, 0, 0);
  return dt.toISOString();
}

function hojeYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

function diasAtrasYmd(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

function diasAtras(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

function inicioDoAnoCorrente(): string {
  const d = new Date();
  return new Date(d.getFullYear(), 0, 1).toISOString();
}

/**
 * Chave de mês no formato YYYY-MM a partir de ISO datetime.
 */
function mesDe(iso: string): string {
  return iso.slice(0, 7);
}

/**
 * Gera a sequência de chaves YYYY-MM entre inicio e hoje (inclusive),
 * em ordem cronológica. Garante que meses sem dados aparecem no gráfico.
 */
function sequenciaMeses(inicioIso: string): string[] {
  const inicio = new Date(inicioIso);
  const hoje = new Date();
  const meses: string[] = [];
  const cursor = new Date(inicio.getFullYear(), inicio.getMonth(), 1);
  const fim = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  while (cursor <= fim) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, "0");
    meses.push(`${y}-${m}`);
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return meses;
}

function labelMes(ym: string, idioma: "pt" | "es"): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString(idioma === "es" ? "es-ES" : "pt-BR", {
    month: "short", year: "2-digit",
  });
}

function AdminRelatoriosPage() {
  const { perfil } = useTenant();
  const { t, idioma } = useT();
  const [periodo, setPeriodo] = useState<Periodo>("6m");
  // Range custom — iniciado quando o preset vira "custom"
  const [customInicio, setCustomInicio] = useState<string>(diasAtrasYmd(30));
  const [customFim, setCustomFim] = useState<string>(hojeYmd());
  const [tenantFiltro, setTenantFiltro] = useState<string>("");
  const [solicitanteFiltro, setSolicitanteFiltro] = useState<string>("");
  const [catFiltro, setCatFiltro] = useState<CategoriaAlteracao | "">("");

  // Faixa de datas efetiva (inicioIso, fimIso?). Para presets a borda
  // superior é omitida (fica = agora); para custom usa as 2 bordas.
  const { inicioIso, fimIso } = useMemo(() => {
    if (periodo === "custom") {
      return {
        inicioIso: customInicio ? toIsoDoDiaLocal(customInicio) : "",
        fimIso: customFim ? toIsoDoDiaLocal(customFim, true) : "",
      };
    }
    if (periodo === "3m") return { inicioIso: diasAtras(90), fimIso: "" };
    if (periodo === "6m") return { inicioIso: diasAtras(180), fimIso: "" };
    if (periodo === "12m") return { inicioIso: diasAtras(365), fimIso: "" };
    return { inicioIso: inicioDoAnoCorrente(), fimIso: "" };
  }, [periodo, customInicio, customFim]);

  const { data: rows, isLoading } = useQuery({
    queryKey: ["admin-relatorios", inicioIso, fimIso],
    queryFn: async () => {
      let q = supabase
        .from("solicitacoes" as never)
        .select(`id, tenant_id, solicitante_id, tipo, status, criado_em, aprovado_em, payload, tenants(nome), solicitante:solicitante_id(nome, email)`)
        .order("criado_em", { ascending: true })
        .limit(5000);
      if (inicioIso) q = q.gte("criado_em", inicioIso);
      if (fimIso) q = q.lte("criado_em", fimIso);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
    enabled: !!perfil?.admin_global && !!inicioIso,
  });

  // Enriquecer com categoria + aplicar filtros em memória
  const linhas = useMemo(() => {
    const base = (rows ?? []).map((r) => ({
      ...r,
      categoria: categoriaDe(r.tipo, r.payload),
      mes: mesDe(r.criado_em),
      tenantNome: r.tenants?.nome ?? "—",
      solicitanteNome: r.solicitante?.nome || r.solicitante?.email || "—",
    }));
    return base
      .filter((r) => !tenantFiltro || r.tenant_id === tenantFiltro)
      .filter((r) => !solicitanteFiltro || r.solicitante_id === solicitanteFiltro)
      .filter((r) => !catFiltro || r.categoria === catFiltro);
  }, [rows, tenantFiltro, solicitanteFiltro, catFiltro]);

  // Lista de tenants pro filtro (todos que apareceram no período).
  const tenantsOpcoes = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows ?? []) {
      if (r.tenant_id && !map.has(r.tenant_id)) {
        map.set(r.tenant_id, r.tenants?.nome ?? r.tenant_id);
      }
    }
    return Array.from(map.entries())
      .map(([id, nome]) => ({ id, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [rows]);

  // Solicitantes que apareceram no período. Filtra por tenant selecionado
  // pra lista não ficar poluída com gente de outras instituições.
  const solicitantesOpcoes = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows ?? []) {
      if (!r.solicitante_id) continue;
      if (tenantFiltro && r.tenant_id !== tenantFiltro) continue;
      if (!map.has(r.solicitante_id)) {
        map.set(r.solicitante_id, r.solicitante?.nome || r.solicitante?.email || r.solicitante_id);
      }
    }
    return Array.from(map.entries())
      .map(([id, nome]) => ({ id, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [rows, tenantFiltro]);

  // KPIs
  const kpis = useMemo(() => {
    const total = linhas.length;
    const aprovadas = linhas.filter((r) => r.status === "aprovada" || r.status === "aplicada").length;
    const emAberto = linhas.filter((r) => r.status === "pendente" || r.status === "em_revisao").length;
    const comTempo = linhas.filter((r) => r.aprovado_em);
    const tempoMs = comTempo.reduce((acc, r) => {
      return acc + (new Date(r.aprovado_em!).getTime() - new Date(r.criado_em).getTime());
    }, 0);
    const tempoMedioH = comTempo.length ? tempoMs / comTempo.length / 1000 / 3600 : 0;
    const taxa = total ? (aprovadas / total) * 100 : 0;
    return { total, taxa, emAberto, tempoMedioH };
  }, [linhas]);

  // Dados do gráfico mensal: linha por mês, uma coluna por categoria.
  const dadosMensal = useMemo(() => {
    const meses = sequenciaMeses(inicioIso);
    const map = new Map<string, Record<string, number | string>>();
    for (const m of meses) {
      const linha: Record<string, number | string> = { mes: m, mesLabel: labelMes(m, idioma) };
      for (const c of CATEGORIAS) linha[c] = 0;
      map.set(m, linha);
    }
    for (const r of linhas) {
      const linha = map.get(r.mes);
      if (!linha) continue;
      linha[r.categoria] = (linha[r.categoria] as number) + 1;
    }
    return Array.from(map.values());
  }, [linhas, inicioIso, idioma]);

  // Top 10 instituições
  const dadosTenant = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of linhas) {
      map.set(r.tenantNome, (map.get(r.tenantNome) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([tenant, total]) => ({ tenant, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);
  }, [linhas]);

  // Pizza por categoria
  const dadosCategoria = useMemo(() => {
    const map = new Map<CategoriaAlteracao, number>();
    for (const r of linhas) map.set(r.categoria, (map.get(r.categoria) ?? 0) + 1);
    return CATEGORIAS
      .map((c) => ({ categoria: c, label: labelCategoria(c, idioma), total: map.get(c) ?? 0 }))
      .filter((d) => d.total > 0);
  }, [linhas, idioma]);

  if (!perfil?.admin_global) {
    return (
      <Card>
        <CardContent className="pt-6 text-sm text-muted-foreground">
          {t("admin_relatorios.so_admin") ?? "Área restrita a administradores globais."}
        </CardContent>
      </Card>
    );
  }

  // Fase 14 — Exportação em CSV com detalhamento linha-a-linha. Mesma
  // base `linhas` que alimenta os gráficos, respeita os filtros atuais.
  function exportarCsv() {
    const colunas = [
      t("admin_relatorios.coluna_protocolo") ?? "Protocolo",
      t("admin_relatorios.coluna_criado") ?? "Criado em",
      t("admin_relatorios.coluna_instituicao") ?? "Instituição",
      t("admin_relatorios.coluna_solicitante") ?? "Solicitante",
      t("admin_relatorios.coluna_categoria") ?? "Categoria",
      t("admin_relatorios.coluna_tipo") ?? "Tipo",
      t("admin_relatorios.coluna_status") ?? "Status",
      t("admin_relatorios.coluna_campo") ?? "Campo alterado",
      t("admin_relatorios.coluna_antes") ?? "Valor anterior",
      t("admin_relatorios.coluna_depois") ?? "Valor novo",
      t("admin_relatorios.coluna_observacoes") ?? "Observações",
      t("admin_relatorios.coluna_aprovado_em") ?? "Aprovado em",
      t("admin_relatorios.coluna_tempo_h") ?? "Tempo p/ aprovar (h)",
    ];
    const linhasCsv = linhas.map((r) => {
      const det = detalharMudanca({ tipo: r.tipo, payload: r.payload }, idioma);
      const tempoH = r.aprovado_em
        ? ((new Date(r.aprovado_em).getTime() - new Date(r.criado_em).getTime()) / 3_600_000).toFixed(1)
        : "";
      return [
        protocoloDe(r.id),
        formatarDataHora(r.criado_em, idioma),
        r.tenantNome,
        r.solicitanteNome,
        labelCategoria(r.categoria, idioma),
        labelTipoSolicitacao(r.tipo, idioma),
        r.status,
        det.campo,
        det.valorAnterior,
        det.valorNovo,
        det.observacoes,
        r.aprovado_em ? formatarDataHora(r.aprovado_em, idioma) : "",
        tempoH,
      ];
    });
    const csv = toCsv([colunas, ...linhasCsv]);
    // BOM pra Excel abrir UTF-8 sem corromper acentos.
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const nome = `relatorio-alteracoes-${new Date().toISOString().slice(0, 10)}.csv`;
    const a = document.createElement("a");
    a.href = url; a.download = nome;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("admin_relatorios.titulo") ?? "Relatório de alterações"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("admin_relatorios.subtitulo") ?? "Visão geral das solicitações por mês, instituição e tipo."}
          </p>
        </div>
        <Button
          onClick={exportarCsv}
          variant="outline"
          disabled={linhas.length === 0}
          title={t("admin_relatorios.exportar_desc") ?? "Baixa uma planilha com uma linha por solicitação, respeitando os filtros atuais."}
        >
          <Download className="mr-2 h-4 w-4" />
          {t("admin_relatorios.exportar") ?? "Exportar CSV"} ({linhas.length})
        </Button>
      </div>

      {/* Filtros */}
      <div className="grid gap-3 md:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            {t("admin_relatorios.periodo") ?? "Período"}
          </label>
          <Select value={periodo} onValueChange={(v) => setPeriodo(v as Periodo)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="3m">{t("admin_relatorios.periodo_3m") ?? "Últimos 3 meses"}</SelectItem>
              <SelectItem value="6m">{t("admin_relatorios.periodo_6m") ?? "Últimos 6 meses"}</SelectItem>
              <SelectItem value="12m">{t("admin_relatorios.periodo_12m") ?? "Últimos 12 meses"}</SelectItem>
              <SelectItem value="ano">{t("admin_relatorios.periodo_ano") ?? "Ano corrente"}</SelectItem>
              <SelectItem value="custom">{t("admin_relatorios.periodo_custom") ?? "Personalizado"}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            {t("admin_relatorios.instituicao") ?? "Instituição"}
          </label>
          <Select value={tenantFiltro || "todos"} onValueChange={(v) => { setTenantFiltro(v === "todos" ? "" : v); setSolicitanteFiltro(""); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">{t("admin_relatorios.todas") ?? "Todas"}</SelectItem>
              {tenantsOpcoes.map((tn) => (
                <SelectItem key={tn.id} value={tn.id}>{tn.nome}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            {t("admin_relatorios.solicitante") ?? "Solicitante"}
          </label>
          <Select value={solicitanteFiltro || "todos"} onValueChange={(v) => setSolicitanteFiltro(v === "todos" ? "" : v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">{t("admin_relatorios.todos") ?? "Todos"}</SelectItem>
              {solicitantesOpcoes.map((u) => (
                <SelectItem key={u.id} value={u.id}>{u.nome}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            {t("admin_relatorios.categoria") ?? "Categoria"}
          </label>
          <Select value={catFiltro || "todas"} onValueChange={(v) => setCatFiltro(v === "todas" ? "" : v as CategoriaAlteracao)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">{t("admin_relatorios.todas") ?? "Todas"}</SelectItem>
              {CATEGORIAS.map((c) => (
                <SelectItem key={c} value={c}>{labelCategoria(c, idioma)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Range custom (só aparece quando período == personalizado) */}
      {periodo === "custom" && (
        <div className="grid gap-3 rounded-md border bg-muted/30 p-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              {t("admin_relatorios.data_inicio") ?? "De"}
            </label>
            <Input type="date" value={customInicio} max={customFim || undefined}
                   onChange={(e) => setCustomInicio(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              {t("admin_relatorios.data_fim") ?? "Até"}
            </label>
            <Input type="date" value={customFim} min={customInicio || undefined} max={hojeYmd()}
                   onChange={(e) => setCustomFim(e.target.value)} />
          </div>
        </div>
      )}

      {/* KPIs */}
      <div className="grid gap-3 md:grid-cols-4">
        <KpiCard
          titulo={t("admin_relatorios.kpi_total") ?? "Total no período"}
          valor={kpis.total}
        />
        <KpiCard
          titulo={t("admin_relatorios.kpi_taxa") ?? "Taxa de aprovação"}
          valor={`${kpis.taxa.toFixed(0)}%`}
        />
        <KpiCard
          titulo={t("admin_relatorios.kpi_tempo") ?? "Tempo médio p/ aprovar"}
          valor={kpis.tempoMedioH > 48
            ? `${(kpis.tempoMedioH / 24).toFixed(1)} d`
            : `${kpis.tempoMedioH.toFixed(1)} h`}
        />
        <KpiCard
          titulo={t("admin_relatorios.kpi_aberto") ?? "Em aberto"}
          valor={kpis.emAberto}
        />
      </div>

      {/* Gráfico 1 — por mês × categoria */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {t("admin_relatorios.titulo_mensal") ?? "Alterações por mês"}
          </CardTitle>
        </CardHeader>
        <CardContent className="h-80">
          {isLoading ? (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              {t("comum.carregando") ?? "Carregando…"}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dadosMensal}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="mesLabel" fontSize={12} />
                <YAxis allowDecimals={false} fontSize={12} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {CATEGORIAS.map((c) => (
                  <Bar key={c} dataKey={c} name={labelCategoria(c, idioma)}
                       stackId="a" fill={COR_CATEGORIA[c]} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Gráfico 2 + 3 lado a lado */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {t("admin_relatorios.titulo_tenant") ?? "Top instituições"}
            </CardTitle>
          </CardHeader>
          <CardContent className="h-80">
            {dadosTenant.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                {t("admin_relatorios.sem_dados") ?? "Sem dados no período."}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dadosTenant} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis type="number" allowDecimals={false} fontSize={12} />
                  <YAxis type="category" dataKey="tenant" width={140} fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="total" name={t("admin_relatorios.total") ?? "Total"} fill="#0ea5e9" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {t("admin_relatorios.titulo_categoria") ?? "Distribuição por categoria"}
            </CardTitle>
          </CardHeader>
          <CardContent className="h-80">
            {dadosCategoria.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                {t("admin_relatorios.sem_dados") ?? "Sem dados no período."}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={dadosCategoria} dataKey="total" nameKey="label"
                    cx="50%" cy="50%" outerRadius={100} label
                  >
                    {dadosCategoria.map((d) => (
                      <Cell key={d.categoria} fill={COR_CATEGORIA[d.categoria]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/**
 * Serializa matriz de valores em CSV RFC-4180 (vírgula, aspas duplas
 * quando necessário, escapa aspas duplicando). Sem dependência externa.
 */
function toCsv(linhas: (string | number)[][]): string {
  return linhas
    .map((l) => l.map((c) => csvEscape(c)).join(","))
    .join("\r\n");
}

function csvEscape(v: string | number): string {
  const s = String(v ?? "");
  if (/[,"\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function KpiCard({ titulo, valor }: { titulo: string; valor: string | number }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-xs font-medium text-muted-foreground">{titulo}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold tabular-nums">{valor}</div>
      </CardContent>
    </Card>
  );
}
