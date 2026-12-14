// Fase 19 — Fila de Abertura de turmas (insumo para o Registro Acadêmico).
// Mostra, por oferta (curso × ano × entrada), as turmas do calendário que
// ainda não foram enviadas ao Registro, as que mudaram desde o envio e as
// que não podem ir (falta código, data ou currículo). Gera o arquivo no
// formato "PROC ABERTURA DE TURMAS POS" e registra o lote.

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CheckCheck, Download, FileSpreadsheet, History, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import {
  chaveCurriculo, csvRegistro, dataBr, montarFila, nomeArquivoRegistro, paraWindows1252,
  pendencia, type Enviada, type ItemFila, type LinhaFonte, type StatusFila,
} from "@/lib/registro-abertura";

interface TenantOpcao {
  id: string;
  nome: string;
}

interface Lote {
  id: string;
  criado_em: string;
  qtd_linhas: number;
  arquivo_nome: string;
  conteudo_csv: string | null;
  so_marcacao: boolean;
  perfis: { nome: string } | null;
}

type Visao = "pendentes" | "nova" | "alterada" | "falta" | "enviada" | "todas";

const ESTILO_STATUS: Record<StatusFila, { rotulo: string; classe: string }> = {
  nova: { rotulo: "Nova", classe: "bg-sky-500/10 text-sky-800 dark:text-sky-300" },
  alterada: { rotulo: "Alterada", classe: "bg-amber-500/15 text-amber-800 dark:text-amber-300" },
  enviada: { rotulo: "Enviada", classe: "bg-muted text-muted-foreground" },
  falta_codigo: { rotulo: "Falta código", classe: "bg-rose-500/10 text-rose-800 dark:text-rose-300" },
};

async function buscarTudo<T>(montar: (de: number, ate: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const todos: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await montar(de, de + 999);
    if (error) throw error;
    const lote = (data ?? []) as T[];
    todos.push(...lote);
    if (lote.length < 1000) break;
  }
  return todos;
}

function baixar(conteudo: string, nome: string) {
  const blob = new Blob([paraWindows1252(conteudo).buffer as ArrayBuffer], { type: "text/csv;charset=windows-1252" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function hojeIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function entra(item: ItemFila, visao: Visao): boolean {
  switch (visao) {
    case "pendentes": return item.status === "nova" || item.status === "alterada";
    case "nova": return item.status === "nova";
    case "alterada": return item.status === "alterada";
    case "falta": return item.status === "falta_codigo" || (item.status !== "enviada" && pendencia(item) !== null);
    case "enviada": return item.status === "enviada";
    default: return true;
  }
}

export function AberturaTurmas({ tenants }: { tenants: TenantOpcao[] }) {
  const qc = useQueryClient();
  const [tenantEscolhido, setTenantEscolhido] = useState<string>("");
  const tenantId = tenantEscolhido || tenants[0]?.id || "";
  const [visao, setVisao] = useState<Visao>("pendentes");
  const [ano, setAno] = useState<string>("todos");
  const [entrada, setEntrada] = useState<string>("todas");
  const [busca, setBusca] = useState("");
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [limiteGrupos, setLimiteGrupos] = useState(25);
  const [confirmarMarcacao, setConfirmarMarcacao] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [rascunhoCurriculo, setRascunhoCurriculo] = useState<Record<string, string>>({});

  const chave = ["abertura-turmas", tenantId];

  const { data, isLoading, error } = useQuery({
    queryKey: chave,
    enabled: !!tenantId,
    queryFn: async () => {
      const [linhas, cursos, curriculos, enviadas, novosCursos] = await Promise.all([
        buscarTudo<LinhaFonte>((de, ate) =>
          supabase.from("calendario_linhas" as never)
            .select("tenant_id, ano, curso_id, dados")
            .eq("tenant_id", tenantId).eq("aba", "disciplinas")
            .order("id").range(de, ate)),
        buscarTudo<{ id: string; tipo_curso: string | null }>((de, ate) =>
          supabase.from("cursos" as never).select("id, tipo_curso").eq("tenant_id", tenantId).order("id").range(de, ate)),
        buscarTudo<{ cod_curso: string; ano: number; entrada: string; curriculo: string }>((de, ate) =>
          supabase.from("curriculos_oferta" as never).select("cod_curso, ano, entrada, curriculo")
            .eq("tenant_id", tenantId).order("cod_curso").range(de, ate)),
        buscarTudo<Enviada>((de, ate) =>
          supabase.from("registro_turmas_enviadas" as never)
            .select("turma, cod_curso, dt_inicio, dt_fim, curriculo, tipo, enviado_em")
            .eq("tenant_id", tenantId).order("turma").range(de, ate)),
        // Currículo informado na solicitação de novo curso: vale para as
        // ofertas do ano de estreia enquanto ninguém preencher outro.
        buscarTudo<{ ano: number | null; payload: Record<string, unknown> }>((de, ate) =>
          supabase.from("solicitacoes" as never).select("ano, payload")
            .eq("tenant_id", tenantId).eq("tipo", "novo_curso").in("status", ["aprovada", "aplicada"])
            .order("criado_em").range(de, ate)),
      ]);
      return { linhas, cursos, curriculos, enviadas, novosCursos };
    },
  });

  const curriculoDoNovoCurso = useMemo(() => {
    const m = new Map<string, string>(); // cod|ano -> curriculo
    for (const s of data?.novosCursos ?? []) {
      const cod = String(s.payload?.codigo ?? "").trim();
      const cur = String(s.payload?.curriculo ?? "").trim();
      if (cod && cur && s.ano) m.set(`${cod}|${s.ano}`, cur);
    }
    return m;
  }, [data]);

  const fila = useMemo(() => {
    if (!data) return [];
    const tipoPorCurso = new Map(data.cursos.map((c) => [c.id, c.tipo_curso ?? ""]));
    const curriculos = new Map<string, string>();
    // Fallback do novo curso primeiro; o preenchido na fila sobrescreve.
    for (const l of data.linhas) {
      const d = l.dados ?? {};
      const cod = String(d["CÓD CURSO"] ?? d["codCurso"] ?? "").trim();
      const ent = String(d["ENTRADA CAPTAÇÃO"] ?? d["entrada"] ?? "").trim();
      const cur = curriculoDoNovoCurso.get(`${cod}|${l.ano}`);
      if (cur) curriculos.set(chaveCurriculo(tenantId, cod, l.ano, ent), cur);
    }
    for (const c of data.curriculos) curriculos.set(chaveCurriculo(tenantId, c.cod_curso, c.ano, c.entrada), c.curriculo);
    const enviadas = new Map(data.enviadas.map((e) => [`${tenantId}|${e.turma}|${e.cod_curso}`, e]));
    return montarFila(data.linhas, tipoPorCurso, curriculos, enviadas);
  }, [data, curriculoDoNovoCurso, tenantId]);

  const contagem = useMemo(() => {
    const c = { nova: 0, alterada: 0, enviada: 0, falta: 0 };
    for (const i of fila) {
      if (i.status === "nova") c.nova++;
      else if (i.status === "alterada") c.alterada++;
      else if (i.status === "enviada") c.enviada++;
      if (entra(i, "falta")) c.falta++;
    }
    return c;
  }, [fila]);

  const anos = useMemo(() => Array.from(new Set(fila.map((i) => i.anoOferta))).sort(), [fila]);
  const entradas = useMemo(() => Array.from(new Set(fila.map((i) => i.entrada).filter(Boolean))).sort(), [fila]);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return fila.filter((i) =>
      entra(i, visao) &&
      (ano === "todos" || String(i.anoOferta) === ano) &&
      (entrada === "todas" || i.entrada === entrada) &&
      (!termo || [i.turma, i.nomeDisciplina, i.codCurso, i.nomeCurso].some((v) => (v ?? "").toLowerCase().includes(termo))),
    );
  }, [fila, visao, ano, entrada, busca]);

  // Agrupa por oferta (curso × ano × entrada): o currículo é por oferta.
  const grupos = useMemo(() => {
    const m = new Map<string, { chave: string; codCurso: string; nomeCurso: string; ano: number; entrada: string; curriculo: string | null; itens: ItemFila[] }>();
    for (const i of visiveis) {
      const k = `${i.codCurso}|${i.anoOferta}|${i.entrada}`;
      let g = m.get(k);
      if (!g) {
        g = { chave: k, codCurso: i.codCurso, nomeCurso: i.nomeCurso, ano: i.anoOferta, entrada: i.entrada, curriculo: i.curriculo, itens: [] };
        m.set(k, g);
      }
      g.itens.push(i);
    }
    return Array.from(m.values()).sort((a, b) =>
      (a.itens[0].dtInicio ?? "9999").localeCompare(b.itens[0].dtInicio ?? "9999") || a.codCurso.localeCompare(b.codCurso));
  }, [visiveis]);

  const porChave = useMemo(() => new Map(fila.map((i) => [i.chave, i])), [fila]);
  const selecionados = useMemo(() => Array.from(marcados).map((k) => porChave.get(k)).filter((i): i is ItemFila => !!i), [marcados, porChave]);
  const prontos = selecionados.filter((i) => pendencia(i) === null);

  const { data: lotes } = useQuery({
    queryKey: ["registro-lotes", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase.from("registro_lotes" as never)
        .select("id, criado_em, qtd_linhas, arquivo_nome, conteudo_csv, so_marcacao, perfis:criado_por(nome)" as never)
        .eq("tenant_id", tenantId).order("criado_em", { ascending: false }).limit(5);
      if (error) throw error;
      return (data ?? []) as unknown as Lote[];
    },
  });

  function alternar(k: string, marcar: boolean) {
    setMarcados((prev) => {
      const n = new Set(prev);
      if (marcar) n.add(k); else n.delete(k);
      return n;
    });
  }

  function alternarVarios(itens: ItemFila[], marcar: boolean) {
    setMarcados((prev) => {
      const n = new Set(prev);
      for (const i of itens) if (i.turma) { if (marcar) n.add(i.chave); else n.delete(i.chave); }
      return n;
    });
  }

  async function salvarCurriculo(g: { codCurso: string; ano: number; entrada: string; chave: string; curriculo: string | null }) {
    const valor = (rascunhoCurriculo[g.chave] ?? "").trim();
    if (rascunhoCurriculo[g.chave] === undefined || valor === (g.curriculo ?? "")) return;
    const { data: u } = await supabase.auth.getUser();
    const { error } = valor
      ? await supabase.from("curriculos_oferta" as never).upsert({
          tenant_id: tenantId, cod_curso: g.codCurso, ano: g.ano, entrada: g.entrada,
          curriculo: valor, atualizado_por: u.user?.id ?? null, atualizado_em: new Date().toISOString(),
        } as never)
      : await supabase.from("curriculos_oferta" as never).delete()
          .eq("tenant_id", tenantId).eq("cod_curso", g.codCurso).eq("ano", g.ano).eq("entrada", g.entrada);
    if (error) {
      toast.error("Não foi possível salvar o currículo", { description: error.message });
      return;
    }
    toast.success(`Currículo salvo: ${g.codCurso} · ${g.ano} · ${g.entrada}`);
    setRascunhoCurriculo((r) => { const n = { ...r }; delete n[g.chave]; return n; });
    await qc.invalidateQueries({ queryKey: chave });
  }

  async function registrarEnvio(itens: ItemFila[], soMarcacao: boolean) {
    setSalvando(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id ?? null;
      const csv = soMarcacao ? null : csvRegistro(itens);
      const nome = soMarcacao ? "marcação manual (sem arquivo)" : nomeArquivoRegistro(hojeIso());
      const { data: lote, error: e1 } = await supabase.from("registro_lotes" as never).insert({
        tenant_id: tenantId, criado_por: uid, qtd_linhas: itens.length,
        arquivo_nome: nome, conteudo_csv: csv, so_marcacao: soMarcacao,
      } as never).select("id").single();
      if (e1) throw e1;
      const loteId = (lote as unknown as { id: string }).id;
      const agora = new Date().toISOString();
      const registros = itens.map((i) => ({
        tenant_id: tenantId, turma: i.turma, cod_curso: i.codCurso,
        dt_inicio: i.dtInicio, dt_fim: i.dtFim,
        curriculo: soMarcacao ? null : i.curriculo, tipo: soMarcacao ? null : i.tipo,
        lote_id: loteId, enviado_por: uid, enviado_em: agora,
      }));
      for (let k = 0; k < registros.length; k += 500) {
        const { error: e2 } = await supabase.from("registro_turmas_enviadas" as never).upsert(registros.slice(k, k + 500) as never);
        if (e2) throw e2;
      }
      if (csv) baixar(csv, nome);
      toast.success(soMarcacao ? `${itens.length} turma(s) marcadas como já enviadas` : `Arquivo gerado com ${itens.length} linha(s)`);
      setMarcados(new Set());
      await Promise.all([
        qc.invalidateQueries({ queryKey: chave }),
        qc.invalidateQueries({ queryKey: ["registro-lotes", tenantId] }),
      ]);
    } catch (e) {
      toast.error("Não foi possível registrar o envio", { description: (e as Error).message });
    } finally {
      setSalvando(false);
    }
  }

  const Cartao = ({ v, rotulo, n, classe }: { v: Visao; rotulo: string; n: number; classe: string }) => (
    <button
      type="button"
      onClick={() => { setVisao(v); setLimiteGrupos(25); }}
      className={`rounded-md p-3 text-left transition ${classe} ${visao === v ? "ring-2 ring-primary/60" : "hover:ring-1 hover:ring-border"}`}
    >
      <div className="text-xs">{rotulo}</div>
      <div className="text-2xl font-semibold">{n}</div>
    </button>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
          Abertura de turmas — Registro Acadêmico
        </CardTitle>
        <CardDescription>
          Turmas e disciplinas do calendário para o Registro criar no sistema acadêmico. O arquivo sai no formato
          “PROC ABERTURA DE TURMAS POS” (separador ;, datas dd/mm/aaaa). Cada envio fica registrado: o que mudar depois
          volta para a fila como “Alterada”.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          {tenants.length > 1 && (
            <div className="w-56">
              <label className="mb-1 block text-xs font-medium text-muted-foreground">Produto</label>
              <Select value={tenantId} onValueChange={(v) => { setTenantEscolhido(v); setMarcados(new Set()); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {tenants.map((tn) => <SelectItem key={tn.id} value={tn.id}>{tn.nome}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="w-32">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Ano</label>
            <Select value={ano} onValueChange={setAno}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                {anos.map((a) => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="w-32">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Entrada</label>
            <Select value={entrada} onValueChange={setEntrada}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas</SelectItem>
                {entradas.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Turma, disciplina ou curso" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Cartao v="pendentes" rotulo="Pendentes (novas + alteradas)" n={contagem.nova + contagem.alterada} classe="bg-primary/5" />
          <Cartao v="nova" rotulo="Novas" n={contagem.nova} classe="bg-sky-500/10 text-sky-900 dark:text-sky-200" />
          <Cartao v="alterada" rotulo="Alteradas desde o envio" n={contagem.alterada} classe="bg-amber-500/10 text-amber-900 dark:text-amber-200" />
          <Cartao v="falta" rotulo="Com pendência" n={contagem.falta} classe="bg-rose-500/10 text-rose-900 dark:text-rose-200" />
          <Cartao v="enviada" rotulo="Já enviadas" n={contagem.enviada} classe="bg-muted" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2">
          <div className="text-sm">
            <span className="font-semibold">{selecionados.length}</span> selecionada(s)
            {selecionados.length > prontos.length && (
              <span className="ml-2 text-xs text-rose-700 dark:text-rose-300">
                {selecionados.length - prontos.length} com pendência ficam fora do arquivo
              </span>
            )}
            {visiveis.some((i) => i.turma) && (
              <button type="button" className="ml-3 text-xs text-primary underline-offset-2 hover:underline"
                onClick={() => alternarVarios(visiveis, true)}>
                selecionar as {visiveis.filter((i) => i.turma).length} da lista
              </button>
            )}
            {selecionados.length > 0 && (
              <button type="button" className="ml-3 text-xs text-muted-foreground underline-offset-2 hover:underline"
                onClick={() => setMarcados(new Set())}>
                limpar
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={selecionados.length === 0 || salvando} onClick={() => setConfirmarMarcacao(true)}>
              <CheckCheck className="mr-2 h-4 w-4" />Marcar como já enviadas
            </Button>
            <Button size="sm" disabled={prontos.length === 0 || salvando} onClick={() => registrarEnvio(prontos, false)}>
              {salvando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              Gerar arquivo ({prontos.length})
            </Button>
          </div>
        </div>

        {isLoading && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando o calendário…</div>}
        {error && <div className="text-sm text-rose-700">Erro ao carregar: {(error as Error).message}</div>}
        {!isLoading && !error && grupos.length === 0 && (
          <div className="rounded-md border p-6 text-center text-sm text-muted-foreground">
            {visao === "pendentes" ? "Nada pendente: todas as turmas do calendário já foram enviadas ao Registro." : "Nenhuma turma neste filtro."}
          </div>
        )}

        <div className="space-y-3">
          {grupos.slice(0, limiteGrupos).map((g) => {
            const marcaveis = g.itens.filter((i) => i.turma);
            const todosMarcados = marcaveis.length > 0 && marcaveis.every((i) => marcados.has(i.chave));
            const valorCurriculo = rascunhoCurriculo[g.chave] ?? g.curriculo ?? "";
            return (
              <div key={g.chave} className="overflow-hidden rounded-md border">
                <div className="flex flex-wrap items-center gap-3 bg-muted/40 px-3 py-2">
                  <Checkbox checked={todosMarcados} disabled={marcaveis.length === 0}
                    onCheckedChange={(v) => alternarVarios(g.itens, v === true)} aria-label="Selecionar a oferta" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{g.codCurso} · {g.nomeCurso}</div>
                    <div className="text-xs text-muted-foreground">Oferta {g.ano} · {g.entrada || "sem entrada"} · {g.itens.length} turma(s)</div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    Currículo
                    <Input
                      className={`h-8 w-28 text-sm ${g.curriculo ? "" : "border-rose-400"}`}
                      placeholder="mês/ano"
                      value={valorCurriculo}
                      onChange={(e) => setRascunhoCurriculo((r) => ({ ...r, [g.chave]: e.target.value }))}
                      onBlur={() => salvarCurriculo(g)}
                      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                    />
                  </label>
                </div>
                <table className="w-full text-xs">
                  <tbody>
                    {g.itens.map((i) => {
                      const p = pendencia(i);
                      const st = ESTILO_STATUS[i.status];
                      return (
                        <tr key={i.chave} className="border-t">
                          <td className="w-8 p-2">
                            <Checkbox checked={marcados.has(i.chave)} disabled={!i.turma}
                              onCheckedChange={(v) => alternar(i.chave, v === true)} aria-label="Selecionar turma" />
                          </td>
                          <td className="p-2">
                            <div className="font-mono text-[11px]">{i.turma ?? "—"}</div>
                            <div className="text-muted-foreground">{i.nomeDisciplina}</div>
                          </td>
                          <td className="whitespace-nowrap p-2">
                            {dataBr(i.dtInicio) || "—"} – {dataBr(i.dtFim) || "—"}
                            {i.mudancas.length > 0 && (
                              <div className="mt-0.5 space-y-0.5 text-[11px] text-amber-800 dark:text-amber-300">
                                {i.mudancas.map((m) => (
                                  <div key={m.campo}>
                                    {m.campo}: <s>{m.campo === "Início" || m.campo === "Fim" ? dataBr(m.de) : m.de ?? "—"}</s>{" → "}
                                    {m.campo === "Início" || m.campo === "Fim" ? dataBr(m.para) : m.para ?? "—"}
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="w-20 p-2 text-muted-foreground">{i.tipo}</td>
                          <td className="w-40 p-2 text-right">
                            <span className={`inline-block rounded px-2 py-0.5 ${st.classe}`}>{st.rotulo}</span>
                            {p && i.status !== "falta_codigo" && i.status !== "enviada" && (
                              <div className="mt-0.5 text-[11px] text-rose-700 dark:text-rose-300">{p}</div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })}
          {grupos.length > limiteGrupos && (
            <Button variant="ghost" className="w-full" onClick={() => setLimiteGrupos((n) => n + 25)}>
              Mostrar mais {Math.min(25, grupos.length - limiteGrupos)} ofertas (de {grupos.length - limiteGrupos} restantes)
            </Button>
          )}
        </div>

        {(lotes?.length ?? 0) > 0 && (
          <div className="rounded-md border p-3">
            <div className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <History className="h-3.5 w-3.5" />Últimos envios
            </div>
            <ul className="space-y-1 text-xs">
              {lotes!.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2">
                  <span>
                    {new Date(l.criado_em).toLocaleString("pt-BR")} · {l.perfis?.nome ?? "—"} · {l.qtd_linhas} linha(s)
                    {l.so_marcacao && <span className="ml-1 text-muted-foreground">(marcadas sem arquivo)</span>}
                  </span>
                  {l.conteudo_csv && (
                    <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => baixar(l.conteudo_csv!, l.arquivo_nome)}>
                      baixar de novo
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>

      <AlertDialog open={confirmarMarcacao} onOpenChange={setConfirmarMarcacao}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Marcar {selecionados.length} turma(s) como já enviadas?</AlertDialogTitle>
            <AlertDialogDescription>
              Use para turmas que o Registro já abriu no sistema acadêmico. Nenhum arquivo é gerado; elas saem da fila e só
              voltam se as datas mudarem no calendário.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => registrarEnvio(selecionados, true)}>Marcar como enviadas</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
