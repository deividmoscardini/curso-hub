import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Inbox,
  RotateCcw,
  SearchX,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/contexts/i18n";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  diferencaDiasCalendario,
  ehNovidade,
  FILTROS_ATUALIZACOES_INICIAIS,
  filtrarAtualizacoes,
  formatarDataAbreviada,
  formatarValorDetalhe,
  formatarVisitaAtualizacoes,
  gerarCsvAtualizacoes,
  labelTipoAtualizacao,
  paginarAtualizacoes,
  type Atualizacao,
  type FiltrosAtualizacoes,
  type PeriodoAtualizacoes,
} from "@/lib/atualizacoes";

const rotaPai = getRouteApi("/_authenticated");

export const Route = createFileRoute("/_authenticated/atualizacoes/")({
  head: () => ({
    meta: [
      { title: "Atualizações da IES — Calendário +A" },
      {
        name: "description",
        content:
          "Feed somente leitura das mudanças detectadas nos calendários das instituições parceiras.",
      },
      { property: "og:title", content: "Atualizações da IES — Calendário +A" },
      {
        property: "og:description",
        content:
          "Acompanhe novas ofertas, alterações de datas e mudanças nos cursos das IES parceiras.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AtualizacoesPage,
});

interface IesOficial {
  codigo: string;
  nome: string;
}

interface FeedAtualizacoes {
  linhas: Atualizacao[];
  nomesIes: Record<string, string>;
}

const CLASSES_TIPO: Record<string, string> = {
  nova_oferta:
    "border-atualizacao-nova-foreground/20 bg-atualizacao-nova text-atualizacao-nova-foreground",
  data_alterada:
    "border-atualizacao-alterada-foreground/20 bg-atualizacao-alterada text-atualizacao-alterada-foreground",
  campo_alterado:
    "border-atualizacao-alterada-foreground/20 bg-atualizacao-alterada text-atualizacao-alterada-foreground",
  oferta_removida:
    "border-atualizacao-removida-foreground/20 bg-atualizacao-removida text-atualizacao-removida-foreground",
  novo_curso:
    "border-atualizacao-curso-foreground/20 bg-atualizacao-curso text-atualizacao-curso-foreground",
  curso_descontinuado:
    "border-atualizacao-descontinuado-foreground/20 bg-atualizacao-descontinuado text-atualizacao-descontinuado-foreground",
  marco:
    "border-atualizacao-marco-foreground/20 bg-atualizacao-marco text-atualizacao-marco-foreground",
};

function AtualizacoesPage() {
  const { user } = rotaPai.useRouteContext();
  const { t, idioma } = useT();
  const queryClient = useQueryClient();
  const [filtros, setFiltros] = useState<FiltrosAtualizacoes>(FILTROS_ATUALIZACOES_INICIAIS);
  const [pagina, setPagina] = useState(1);

  const visitaQuery = useQuery({
    queryKey: ["atualizacoes-visita", user.id],
    queryFn: async (): Promise<string | null> => {
      const { data: perfil, error: erroPerfil } = await supabase
        .from("perfis" as never)
        .select("ultima_visita_atualizacoes")
        .eq("id", user.id)
        .maybeSingle();
      if (erroPerfil) throw erroPerfil;

      const ultimaVisita =
        (perfil as unknown as { ultima_visita_atualizacoes: string | null } | null)
          ?.ultima_visita_atualizacoes ?? null;
      const { error: erroVisita } = await supabase.rpc(
        "contar_e_marcar_visita_atualizacoes" as never,
      );
      if (erroVisita) throw erroVisita;

      queryClient.setQueryData(["novidades-atualizacoes", user.id], 0);
      return ultimaVisita;
    },
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const feedQuery = useQuery({
    queryKey: ["atualizacoes-feed", user.id, visitaQuery.dataUpdatedAt],
    enabled: visitaQuery.isSuccess,
    queryFn: async (): Promise<FeedAtualizacoes> => {
      const [respostaAtualizacoes, respostaIes] = await Promise.all([
        supabase
          .from("atualizacoes" as never)
          .select(
            "id, data, ies_codigo, tipo, aba, curso_sigla, curso_nome, titulo, descricao, detalhes, criado_em",
          )
          .order("data", { ascending: false })
          .order("criado_em", { ascending: false }),
        supabase.from("ies_oficial" as never).select("codigo, nome"),
      ]);
      if (respostaAtualizacoes.error) throw respostaAtualizacoes.error;

      const ies = respostaIes.error ? [] : ((respostaIes.data ?? []) as unknown as IesOficial[]);
      return {
        linhas: (respostaAtualizacoes.data ?? []) as unknown as Atualizacao[],
        nomesIes: Object.fromEntries(ies.map((item) => [item.codigo, item.nome])),
      };
    },
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const linhas = useMemo(() => feedQuery.data?.linhas ?? [], [feedQuery.data]);
  const nomesIes = useMemo(() => feedQuery.data?.nomesIes ?? {}, [feedQuery.data]);
  const filtradas = useMemo(() => filtrarAtualizacoes(linhas, filtros), [linhas, filtros]);
  const paginacao = useMemo(() => paginarAtualizacoes(filtradas, pagina), [filtradas, pagina]);

  useEffect(() => setPagina(1), [filtros]);
  useEffect(() => {
    if (pagina !== paginacao.paginaAtual) setPagina(paginacao.paginaAtual);
  }, [pagina, paginacao.paginaAtual]);

  const opcoes = useMemo(() => {
    const distintos = (valores: string[]) =>
      Array.from(new Set(valores.filter(Boolean))).sort((a, b) => a.localeCompare(b, idioma));
    return {
      ies: distintos(linhas.map((linha) => linha.ies_codigo)),
      tipos: distintos(linhas.map((linha) => linha.tipo)),
      abas: distintos(linhas.map((linha) => linha.aba ?? "")),
    };
  }, [linhas, idioma]);

  const mudarFiltro = (patch: Partial<FiltrosAtualizacoes>) => {
    setFiltros((atual) => ({ ...atual, ...patch }));
  };

  const limparFiltros = () => setFiltros(FILTROS_ATUALIZACOES_INICIAIS);

  const exportarCsv = () => {
    const blob = new Blob([gerarCsvAtualizacoes(filtradas, nomesIes)], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `atualizacoes-ies-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const carregando = visitaQuery.isLoading || (visitaQuery.isSuccess && feedQuery.isLoading);
  const erro = visitaQuery.error ?? feedQuery.error;
  const ultimaVisita = visitaQuery.data ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("atualizacoes.titulo")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {visitaQuery.isLoading
              ? t("comum.carregando")
              : ultimaVisita
                ? t("atualizacoes.ultima_visita", {
                    data: formatarVisitaAtualizacoes(ultimaVisita, idioma),
                  })
                : t("atualizacoes.primeira_visita")}
          </p>
        </div>
        {!carregando && !erro && (
          <div className="text-sm font-medium text-muted-foreground">
            {t(
              filtradas.length === 1 ? "atualizacoes.contagem_um" : "atualizacoes.contagem_varias",
              {
                n: filtradas.length,
              },
            )}
          </div>
        )}
      </div>

      <div className="space-y-3 rounded-lg border bg-card p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2" aria-label={t("atualizacoes.periodo")}>
          <span className="mr-1 text-xs font-medium text-muted-foreground">
            {t("atualizacoes.periodo")}
          </span>
          {(["hoje", "7", "30", "90", "todos"] as PeriodoAtualizacoes[]).map((periodo) => (
            <Button
              key={periodo}
              type="button"
              size="sm"
              variant={filtros.periodo === periodo ? "default" : "outline"}
              onClick={() => mudarFiltro({ periodo })}
            >
              {t(
                periodo === "hoje" || periodo === "todos"
                  ? `atualizacoes.${periodo}`
                  : `atualizacoes.dias_${periodo}`,
              )}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-40 flex-1">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              {t("atualizacoes.ies")}
            </label>
            <Select value={filtros.ies} onValueChange={(ies) => mudarFiltro({ ies })}>
              <SelectTrigger className="bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">{t("atualizacoes.todas_ies")}</SelectItem>
                {opcoes.ies.map((codigo) => (
                  <SelectItem key={codigo} value={codigo}>
                    {codigo} · {nomesIes[codigo] ?? codigo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-40 flex-1">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              {t("atualizacoes.tipo")}
            </label>
            <Select value={filtros.tipo} onValueChange={(tipo) => mudarFiltro({ tipo })}>
              <SelectTrigger className="bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">{t("atualizacoes.todos_tipos")}</SelectItem>
                {opcoes.tipos.map((tipo) => (
                  <SelectItem key={tipo} value={tipo}>
                    {labelTipoAtualizacao(tipo, idioma)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-40 flex-1">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              {t("atualizacoes.aba")}
            </label>
            <Select value={filtros.aba} onValueChange={(aba) => mudarFiltro({ aba })}>
              <SelectTrigger className="bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">{t("atualizacoes.todas_abas")}</SelectItem>
                {opcoes.abas.map((aba) => (
                  <SelectItem key={aba} value={aba}>
                    {aba}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-44 flex-1">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              {t("atualizacoes.curso")}
            </label>
            <Input
              value={filtros.curso}
              onChange={(event) => mudarFiltro({ curso: event.target.value })}
              placeholder={t("atualizacoes.curso_placeholder")}
              className="bg-background"
            />
          </div>
          <div className="min-w-48 flex-1">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              {t("atualizacoes.busca")}
            </label>
            <Input
              value={filtros.busca}
              onChange={(event) => mudarFiltro({ busca: event.target.value })}
              placeholder={t("atualizacoes.busca_placeholder")}
              className="bg-background"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={limparFiltros}>
              <RotateCcw />
              {t("atualizacoes.limpar_filtros")}
            </Button>
            <Button type="button" size="sm" onClick={exportarCsv} disabled={filtradas.length === 0}>
              <Download />
              {t("atualizacoes.exportar_csv")}
            </Button>
          </div>
        </div>
      </div>

      {carregando ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            {t("comum.carregando")}
          </CardContent>
        </Card>
      ) : erro ? (
        <Card>
          <CardContent role="alert" className="p-8 text-center text-sm text-muted-foreground">
            {t("atualizacoes.erro_carregar")}
          </CardContent>
        </Card>
      ) : linhas.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <Inbox className="h-9 w-9 text-muted-foreground" />
            <p className="max-w-2xl text-sm text-muted-foreground">
              {t("atualizacoes.sem_atualizacoes")}
            </p>
          </CardContent>
        </Card>
      ) : filtradas.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-4 p-10 text-center">
            <SearchX className="h-9 w-9 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{t("atualizacoes.sem_resultados")}</p>
            <Button type="button" variant="default" onClick={limparFiltros}>
              <RotateCcw />
              {t("atualizacoes.limpar_filtros")}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="space-y-3">
            {paginacao.itens.map((item) => (
              <AtualizacaoCard
                key={item.id}
                item={item}
                nomeIes={nomesIes[item.ies_codigo] ?? item.ies_codigo}
                novidade={ehNovidade(item.criado_em, ultimaVisita)}
              />
            ))}
          </div>
          {paginacao.totalPaginas > 1 && (
            <nav
              className="flex flex-wrap items-center justify-center gap-3"
              aria-label={t("atualizacoes.pagina_de", {
                atual: paginacao.paginaAtual,
                total: paginacao.totalPaginas,
              })}
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={paginacao.paginaAtual === 1}
                onClick={() => setPagina((atual) => Math.max(1, atual - 1))}
              >
                <ChevronLeft />
                {t("atualizacoes.anterior")}
              </Button>
              <span className="text-xs text-muted-foreground">
                {t("atualizacoes.pagina_de", {
                  atual: paginacao.paginaAtual,
                  total: paginacao.totalPaginas,
                })}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={paginacao.paginaAtual === paginacao.totalPaginas}
                onClick={() => setPagina((atual) => Math.min(paginacao.totalPaginas, atual + 1))}
              >
                {t("atualizacoes.proxima")}
                <ChevronRight />
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

function AtualizacaoCard({
  item,
  nomeIes,
  novidade,
}: {
  item: Atualizacao;
  nomeIes: string;
  novidade: boolean;
}) {
  const { t, idioma } = useT();
  const diferenca = diferencaDiasCalendario(item.data);
  const relativo =
    diferenca === 0
      ? t("atualizacoes.hoje")
      : diferenca === 1
        ? t("atualizacoes.ontem")
        : diferenca != null && diferenca >= 0
          ? t("atualizacoes.ha_dias", { n: diferenca })
          : formatarDataAbreviada(item.data, idioma);
  const detalhes = lerDetalhes(item.detalhes);
  const curso = [item.curso_sigla, item.curso_nome].filter(Boolean).join(" · ");

  return (
    <Card className="shadow-sm">
      <CardContent className="grid gap-4 p-4 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:p-5 lg:grid-cols-[6rem_minmax(0,1fr)_minmax(10rem,16rem)]">
        <div className="sm:pt-0.5">
          <div className="text-sm font-semibold">{relativo}</div>
          <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
            <CalendarDays className="h-3.5 w-3.5" />
            {formatarDataAbreviada(item.data, idioma)}
          </div>
        </div>

        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge className={CLASSES_TIPO[item.tipo] ?? "bg-muted text-muted-foreground"}>
              {labelTipoAtualizacao(item.tipo, idioma)}
            </Badge>
            <Badge variant="secondary">
              {item.ies_codigo} · {nomeIes}
            </Badge>
            {item.aba && <span className="text-xs text-muted-foreground">{item.aba}</span>}
          </div>
          <div className="flex items-start gap-2">
            {novidade && (
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-atualizacao-novidade">
                <span className="sr-only">{t("atualizacoes.novidade")}</span>
              </span>
            )}
            <h2 className="text-sm font-semibold leading-6">{item.titulo}</h2>
          </div>
          {item.descricao && (
            <p className="mt-1 text-sm leading-6 text-muted-foreground">{item.descricao}</p>
          )}
          {detalhes && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-xs">
              <span className="font-medium">
                {t("atualizacoes.campo")}: {formatarValorDetalhe(detalhes.campo, idioma)}
              </span>
              <span className="text-muted-foreground line-through">
                {formatarValorDetalhe(detalhes.de, idioma)}
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="font-semibold">{formatarValorDetalhe(detalhes.para, idioma)}</span>
            </div>
          )}
        </div>

        {curso && (
          <div className="min-w-0 text-sm sm:col-start-2 lg:col-start-auto lg:text-right">
            <span className="font-medium">{item.curso_sigla ?? ""}</span>
            {item.curso_sigla && item.curso_nome && (
              <span className="text-muted-foreground"> · </span>
            )}
            <span className="text-muted-foreground">{item.curso_nome ?? ""}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function lerDetalhes(detalhes: unknown): { campo: unknown; de: unknown; para: unknown } | null {
  if (!detalhes || typeof detalhes !== "object" || Array.isArray(detalhes)) return null;
  const valor = detalhes as Record<string, unknown>;
  if (!("campo" in valor) && !("de" in valor) && !("para" in valor)) return null;
  return { campo: valor.campo ?? "—", de: valor.de, para: valor.para };
}
