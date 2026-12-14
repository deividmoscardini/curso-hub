import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useT } from "@/contexts/i18n";
import { nomeDoProduto, type Membro } from "@/contexts/tenant";
import type { AbaCalendario } from "@/lib/colunas-calendario";
import {
  ORDEM_ABAS,
  agruparDia,
  eventosNoIntervalo,
  gradeDoMes,
  type EventoAgenda,
  type LinhaAgenda,
} from "@/lib/agenda";

const COR_ABA: Record<AbaCalendario, string> = {
  disciplinas: "bg-sky-500",
  projeto_aplicacao: "bg-violet-500",
  prova_substitutiva: "bg-amber-500",
  fechamento: "bg-emerald-500",
};

const PAGINA = 1000;

async function buscarLinhas(tenantIds: string[]): Promise<LinhaAgenda[]> {
  const todas: LinhaAgenda[] = [];
  // PostgREST devolve no máximo 1000 linhas por pedido: pagina.
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabase
      .from("calendario_linhas")
      .select("id, tenant_id, aba, dados")
      .in("tenant_id", tenantIds)
      .order("id", { ascending: true })
      .range(de, de + PAGINA - 1);
    if (error) throw error;
    todas.push(...((data ?? []) as unknown as LinhaAgenda[]));
    if (!data || data.length < PAGINA) break;
  }
  return todas;
}

function hojeISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function AgendaCalendario({
  tenantIds,
  tenants,
  mes,
  dia,
  abas,
  onMudar,
}: {
  tenantIds: string[];
  tenants: Membro[];
  /** YYYY-MM */
  mes: string;
  /** YYYY-MM-DD ou null */
  dia: string | null;
  /** Abas visíveis ([] = todas). */
  abas: AbaCalendario[];
  onMudar: (patch: { mes?: string; dia?: string | null; abas?: AbaCalendario[] }) => void;
}) {
  const { t, idioma } = useT();
  const locale = idioma === "es" ? "es-ES" : "pt-BR";
  const variosProdutos = tenantIds.length > 1;
  const abasVisiveis = abas.length > 0 ? abas : ORDEM_ABAS;

  const ABA_LABEL: Record<AbaCalendario, string> = {
    disciplinas: t("calendario.aba_disciplinas"),
    projeto_aplicacao: t("calendario.aba_projeto_aplicacao"),
    prova_substitutiva: t("calendario.aba_prova_substitutiva"),
    fechamento: t("calendario.aba_fechamento"),
  };

  const { data: linhas, isLoading } = useQuery({
    queryKey: ["agenda-linhas", tenantIds.join(",")],
    queryFn: () => buscarLinhas(tenantIds),
    enabled: tenantIds.length > 0,
    staleTime: 60_000,
  });

  const [ano, mes1] = mes.split("-").map(Number);
  const grade = useMemo(() => gradeDoMes(ano, mes1 - 1), [ano, mes1]);

  const eventos = useMemo(() => {
    if (!linhas) return [];
    const visiveis = linhas.filter((l) => abasVisiveis.includes(l.aba));
    return eventosNoIntervalo(visiveis, grade[0].iso, grade[grade.length - 1].iso);
  }, [linhas, grade, abasVisiveis]);

  const porDia = useMemo(() => {
    const m = new Map<string, EventoAgenda[]>();
    for (const e of eventos) {
      const l = m.get(e.data) ?? [];
      l.push(e);
      m.set(e.data, l);
    }
    return m;
  }, [eventos]);

  const maxDia = useMemo(() => Math.max(1, ...Array.from(porDia.values()).map((l) => l.length)), [porDia]);

  const mudarMes = (delta: number) => {
    const d = new Date(Date.UTC(ano, mes1 - 1 + delta, 1));
    onMudar({ mes: d.toISOString().slice(0, 7), dia: null });
  };

  const hoje = hojeISO();
  const tituloMes = new Date(Date.UTC(ano, mes1 - 1, 1)).toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const diasSemana = Array.from({ length: 7 }, (_, i) =>
    new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(locale, { weekday: "short", timeZone: "UTC" }).replace(".", ""),
  );

  const eventosDia = dia ? (porDia.get(dia) ?? []) : [];
  const grupos = agruparDia(eventosDia);

  const alternarAba = (a: AbaCalendario) => {
    const atual = abas.length > 0 ? abas : ORDEM_ABAS;
    const novo = atual.includes(a) ? atual.filter((x) => x !== a) : [...atual, a];
    onMudar({ abas: novo.length === ORDEM_ABAS.length || novo.length === 0 ? [] : novo });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => mudarMes(-1)} aria-label={t("agenda.mes_anterior")}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => mudarMes(1)} aria-label={t("agenda.proximo_mes")}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onMudar({ mes: hoje.slice(0, 7), dia: hoje })}
          >
            {t("agenda.hoje")}
          </Button>
        </div>
        <h2 className="text-lg font-semibold capitalize">{tituloMes}</h2>
        <div className="ml-auto flex flex-wrap gap-1.5">
          {ORDEM_ABAS.map((a) => {
            const ativa = abasVisiveis.includes(a);
            return (
              <button
                key={a}
                type="button"
                onClick={() => alternarAba(a)}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                  ativa ? "bg-background" : "bg-muted/40 text-muted-foreground line-through opacity-70"
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${COR_ABA[a]}`} />
                {ABA_LABEL[a]}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]">
        <div className="overflow-hidden rounded-md border bg-background">
          <div className="grid grid-cols-7 border-b bg-muted/60 text-center text-[11px] font-medium uppercase text-muted-foreground">
            {diasSemana.map((d) => (
              <div key={d} className="py-1.5">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {grade.map(({ iso, doMes }) => {
              const evs = porDia.get(iso) ?? [];
              const n = evs.length;
              const abasDoDia = ORDEM_ABAS.filter((a) => evs.some((e) => e.aba === a));
              const selecionado = iso === dia;
              const intensidade = n === 0 ? 0 : 0.08 + 0.32 * (n / maxDia);
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => onMudar({ dia: iso })}
                  className={`relative flex h-20 flex-col items-start gap-1 border-b border-r p-1.5 text-left transition hover:ring-2 hover:ring-inset hover:ring-primary/40 ${
                    doMes ? "" : "text-muted-foreground/50"
                  } ${selecionado ? "ring-2 ring-inset ring-primary" : ""}`}
                  style={
                    n > 0
                      ? { backgroundColor: `color-mix(in srgb, var(--primary) ${Math.round(intensidade * 100)}%, transparent)` }
                      : undefined
                  }
                >
                  <span
                    className={`text-xs ${iso === hoje ? "rounded-full bg-primary px-1.5 font-semibold text-primary-foreground" : ""}`}
                  >
                    {Number(iso.slice(8, 10))}
                  </span>
                  {n > 0 && (
                    <>
                      <span className="text-[11px] font-medium">{n}</span>
                      <span className="mt-auto flex gap-0.5">
                        {abasDoDia.map((a) => (
                          <span key={a} className={`h-1.5 w-1.5 rounded-full ${COR_ABA[a]}`} />
                        ))}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <Card className="lg:max-h-[calc(100vh-14rem)] lg:overflow-hidden">
          <CardContent className="flex h-full flex-col p-0">
            {isLoading ? (
              <p className="p-4 text-sm text-muted-foreground">{t("agenda.carregando")}</p>
            ) : !dia ? (
              <div className="p-6 text-center text-sm text-muted-foreground">
                <CalendarDays className="mx-auto mb-2 h-8 w-8 opacity-50" />
                {t("agenda.escolha_dia")}
              </div>
            ) : (
              <>
                <div className="border-b bg-muted/40 px-4 py-3">
                  <div className="text-sm font-semibold capitalize">
                    {new Date(dia + "T12:00:00Z").toLocaleDateString(locale, {
                      weekday: "long",
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                      timeZone: "UTC",
                    })}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {eventosDia.length === 1 ? t("agenda.um_evento") : t("agenda.n_eventos", { n: eventosDia.length })}
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto">
                  {grupos.length === 0 ? (
                    <p className="p-4 text-sm text-muted-foreground">{t("agenda.sem_eventos_dia")}</p>
                  ) : (
                    grupos.map((g) => (
                      <section key={g.aba} className="border-b last:border-b-0">
                        <h3 className="flex items-center gap-2 px-4 pt-3 text-xs font-semibold uppercase text-muted-foreground">
                          <span className={`h-2 w-2 rounded-full ${COR_ABA[g.aba]}`} />
                          {ABA_LABEL[g.aba]}
                        </h3>
                        {g.marcos.map((m) => (
                          <div key={m.marco} className="px-4 py-2">
                            <div className="text-sm font-medium">
                              {m.marco} <span className="text-xs font-normal text-muted-foreground">({m.itens.length})</span>
                            </div>
                            <ul className="mt-1 space-y-1">
                              {m.itens.map((e, i) => (
                                <li key={i} className="text-xs leading-snug">
                                  {variosProdutos && (
                                    <span className="mr-1 rounded bg-muted px-1 py-0.5 text-[10px]">
                                      {nomeDoProduto(tenants, e.tenantId)}
                                    </span>
                                  )}
                                  <span>{e.descricao}</span>
                                  {e.detalhe && <span className="text-muted-foreground"> — {e.detalhe}</span>}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </section>
                    ))
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
