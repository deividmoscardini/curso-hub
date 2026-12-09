import { createFileRoute, Outlet, redirect, Link, useRouter } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import {
  SidebarProvider,
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarTrigger,
  SidebarHeader,
  SidebarFooter,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, FileText, Package, ScrollText, LogOut, Users, Inbox, Wrench, BarChart3, Building2, Share2, Bell } from "lucide-react";
import { textoBadgeNovidades } from "@/lib/atualizacoes";
import { useT } from "@/contexts/i18n";
import { SeletorIdioma } from "@/components/SeletorIdioma";
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { TenantContext, type Perfil, type PapelTenant, type Membro } from "@/contexts/tenant";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Clock, XCircle } from "lucide-react";
export { useTenant } from "@/contexts/tenant";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { t } = useT();

  const { data: perfil, isLoading: perfilLoading } = useQuery({
    queryKey: ["perfil", user.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("perfis" as never)
        .select("id, nome, email, admin_global, status, motivo_rejeicao")
        .eq("id", user.id)
        .maybeSingle();
      if (error) throw error;
      return data as Perfil | null;
    },
  });

  const { data: membros, isLoading: membrosLoading } = useQuery({
    queryKey: ["membros", user.id],
    queryFn: async () => {
      // admin_global vê todos os tenants; membro comum vê os seus
      if (perfil?.admin_global) {
        const { data, error } = await supabase
          .from("tenants" as never)
          .select("id, slug, nome, brand_slug")
          .order("nome");
        if (error) throw error;
        const tenants = (data ?? []) as unknown as Array<{ id: string; slug: string; nome: string; brand_slug: string }>;
        return tenants.map((tenant) => ({
          tenant_id: tenant.id, papel: "owner" as PapelTenant, tenants: tenant,
        }));
      }
      const { data, error } = await supabase
        .from("membros" as never)
        .select("tenant_id, papel, tenants(id, slug, nome, brand_slug)")
        .eq("perfil_id", user.id);
      if (error) throw error;
      return (data ?? []) as unknown as Membro[];
    },
    enabled: perfil !== undefined,
  });

  const [tenantId, setTenantId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("tenantId");
  });

  useEffect(() => {
    if (!tenantId && membros && membros.length > 0) {
      const first = membros[0].tenant_id;
      setTenantId(first);
      localStorage.setItem("tenantId", first);
    }
  }, [tenantId, membros]);

  const membroAtual = membros?.find((m) => m.tenant_id === tenantId) ?? null;
  const papel = membroAtual?.papel ?? null;

  const handleSignOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    localStorage.removeItem("tenantId");
    await supabase.auth.signOut();
    router.navigate({ to: "/auth", replace: true });
  };

  const isActive = (path: string) => pathname === path || pathname.startsWith(path + "/");
  const podeEditar = perfil?.admin_global || ["owner", "editor"].includes(papel ?? "");
  const podeSolicitar = perfil?.admin_global || !!papel;

  // Guard de status: pendente ou rejeitado nao acessa nada.
  // admin_global bypassa (evita cadeado se algum dia tudo travar).
  if (perfil && !perfil.admin_global && perfil.status !== "aprovado") {
    return <StatusBloqueio perfil={perfil} onSignOut={handleSignOut} />;
  }

  return (
    <TenantContext.Provider value={{ tenantId, tenants: membros ?? [], perfil: perfil ?? null, papel, loading: perfilLoading || membrosLoading }}>
      <SidebarProvider>
        <div className="flex min-h-screen w-full">
          <Sidebar collapsible="icon">
            <SidebarHeader>
              <div className="flex items-center gap-2 px-2 py-1">
                {/* Logo +A oficial (skill identidade-mais-a). Sidebar tem
                    fundo chumbo, então usa a versão fundo-cinza-chumbo. */}
                <img
                  src="/brands/mais-a/logo-fundo-cinza-chumbo.png"
                  alt="+A Educação"
                  className="h-8 w-8 shrink-0"
                />
                <div className="flex min-w-0 flex-col overflow-hidden">
                  <span className="truncate text-sm font-semibold">Calendário +A</span>
                  <span className="truncate text-xs text-sidebar-foreground/70">
                    {perfil?.email ?? user.email}
                  </span>
                </div>
              </div>
              {(membros?.length ?? 0) > 0 && (
                <div className="px-2 pb-1">
                  <Select
                    value={tenantId ?? undefined}
                    onValueChange={(v) => {
                      setTenantId(v);
                      localStorage.setItem("tenantId", v);
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Selecionar produto" />
                    </SelectTrigger>
                    <SelectContent>
                      {membros?.map((m) => (
                        <SelectItem key={m.tenant_id} value={m.tenant_id}>
                          {m.tenants?.nome ?? m.tenant_id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </SidebarHeader>

            <SidebarContent>
              <SidebarGroup>
                <SidebarGroupLabel>{t("layout.calendario")}</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    <SidebarMenuItem>
                      <SidebarMenuButton asChild isActive={isActive("/calendario")}>
                        <Link to="/calendario">
                          <CalendarDays />
                          <span>{t("layout.visao_calendario")}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                    <SidebarMenuItem>
                      <SidebarMenuButton asChild isActive={isActive("/atualizacoes")}>
                        <Link to="/atualizacoes">
                          <Bell />
                          <span>{t("layout.atualizacoes")}</span>
                          <NovidadesAtualizacoesBadge
                            userId={user.id}
                            enabled={!!perfil && (perfil.admin_global || perfil.status === "aprovado") && pathname !== "/atualizacoes"}
                          />
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>

              {podeSolicitar && (
                <SidebarGroup>
                  <SidebarGroupLabel>{t("layout.fluxo")}</SidebarGroupLabel>
                  <SidebarGroupContent>
                    <SidebarMenu>
                      <SidebarMenuItem>
                        <SidebarMenuButton asChild isActive={isActive("/solicitacoes")}>
                          <Link to="/solicitacoes">
                            <FileText />
                            <span>{t("layout.solicitacoes")}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    </SidebarMenu>
                  </SidebarGroupContent>
                </SidebarGroup>
              )}

              {(perfil?.admin_global || podeEditar) && (
                <SidebarGroup>
                  <SidebarGroupLabel>{t("layout.administracao")}</SidebarGroupLabel>
                  <SidebarGroupContent>
                    <SidebarMenu>
                      <SidebarMenuItem>
                        <SidebarMenuButton asChild isActive={isActive("/produtos")}>
                          <Link to="/produtos">
                            <Package />
                            <span>{t("layout.produtos")}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                      {perfil?.admin_global && (
                        <>
                          <SidebarMenuItem>
                            <SidebarMenuButton asChild isActive={isActive("/admin/usuarios")}>
                              <Link to="/admin/usuarios">
                                <Users />
                                <span>{t("layout.usuarios")}</span>
                                <PendentesBadge />
                              </Link>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                          <SidebarMenuItem>
                            <SidebarMenuButton asChild isActive={isActive("/admin/solicitacoes")}>
                              <Link to="/admin/solicitacoes">
                                <Inbox />
                                <span>{t("layout.fila_solicitacoes")}</span>
                              </Link>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                          <SidebarMenuItem>
                            <SidebarMenuButton asChild isActive={isActive("/admin/calendario")}>
                              <Link to="/admin/calendario">
                                <Wrench />
                                <span>{t("layout.calendario_admin")}</span>
                              </Link>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                          <SidebarMenuItem>
                            <SidebarMenuButton asChild isActive={isActive("/admin/relatorios")}>
                              <Link to="/admin/relatorios">
                                <BarChart3 />
                                <span>{t("layout.relatorios") ?? "Relatórios"}</span>
                              </Link>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                          <SidebarMenuItem>
                            <SidebarMenuButton asChild isActive={isActive("/admin/ies")}>
                              <Link to="/admin/ies">
                                <Building2 />
                                <span>{t("layout.ies") ?? "IES oficiais"}</span>
                              </Link>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                          <SidebarMenuItem>
                            <SidebarMenuButton asChild isActive={isActive("/admin/exportacoes")}>
                              <Link to="/admin/exportacoes">
                                <Share2 />
                                <span>{t("layout.exportacoes") ?? "Exportações"}</span>
                              </Link>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                          <SidebarMenuItem>
                            <SidebarMenuButton asChild isActive={isActive("/auditoria")}>
                              <Link to="/auditoria">
                                <ScrollText />
                                <span>{t("layout.auditoria")}</span>
                              </Link>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        </>
                      )}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </SidebarGroup>
              )}
            </SidebarContent>

            <SidebarFooter>
              <Button variant="ghost" size="sm" onClick={handleSignOut} className="justify-start">
                <LogOut className="mr-2 h-4 w-4" />
                {t("comum.sair")}
              </Button>
            </SidebarFooter>
          </Sidebar>

          <div className="flex flex-1 flex-col min-w-0">
            <header className="flex h-12 items-center justify-between gap-2 border-b bg-background px-4">
              <div className="flex items-center gap-2">
                <SidebarTrigger />
                <div className="text-sm text-muted-foreground">
                  {perfil ? (
                    <span className="flex items-center gap-2">
                      {perfil.nome || perfil.email}
                      {perfil.admin_global && <Badge variant="secondary" className="text-[10px]">{t("layout.admin_badge")}</Badge>}
                      {papel && !perfil.admin_global && (
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {papel.replace("_", " ")}
                        </Badge>
                      )}
                    </span>
                  ) : null}
                </div>
              </div>
              <SeletorIdioma />
            </header>
            <main className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden bg-muted/20 p-4 sm:p-6">
              <Outlet />
            </main>
          </div>
        </div>
      </SidebarProvider>
    </TenantContext.Provider>
  );
}

// Contador de itens criados depois da última visita ao feed. A leitura não
// marca a visita; isso só acontece ao abrir a própria tela de Atualizações.
function NovidadesAtualizacoesBadge({ userId, enabled }: { userId: string; enabled: boolean }) {
  const { data } = useQuery({
    queryKey: ["novidades-atualizacoes", userId],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("contar_novidades_atualizacoes" as never);
      if (error) throw error;
      return Number(data ?? 0);
    },
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
  const texto = textoBadgeNovidades(data ?? 0);
  if (!texto) return null;
  return <Badge variant="destructive" className="ml-auto animate-pulse text-[10px]">{texto}</Badge>;
}

// Fase 6.M6 — Badge numerico ao lado do link "Usuarios" quando ha
// pendentes de aprovacao. Substitui o banner "N aguardando aprovacao"
// que ficava no topo da /admin/usuarios.
function PendentesBadge() {
  const { data } = useQuery({
    queryKey: ["pendentes-count"],
    queryFn: async () => {
      const { count } = await supabase.from("perfis" as never)
        .select("id", { count: "exact", head: true })
        .eq("status", "pendente");
      return count ?? 0;
    },
    refetchInterval: 30000,
  });
  if (!data) return null;
  return <Badge variant="destructive" className="ml-auto text-[10px]">{data}</Badge>;
}

// Tela mostrada quando o user esta pendente/rejeitado — bloqueia todas as
// rotas autenticadas. Sair volta pra /auth.
function StatusBloqueio({ perfil, onSignOut }: { perfil: Perfil; onSignOut: () => void }) {
  const { t } = useT();
  const isPendente = perfil.status === "pendente";
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 px-4">
      <div className="absolute right-4 top-4">
        <SeletorIdioma />
      </div>
      <Card className="max-w-md">
        <CardHeader className="text-center">
          <img
            src="/brands/mais-a/logo-fundo-claro.png"
            alt="+A Educação"
            className="mx-auto mb-2 h-12 w-12"
          />
          <div className="mx-auto mb-2 flex h-8 w-8 items-center justify-center text-muted-foreground">
            {isPendente ? <Clock className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
          </div>
          <CardTitle>
            {isPendente ? t("auth.status_titulo_pendente") : t("auth.status_titulo_rejeitado")}
          </CardTitle>
          <CardDescription>
            {isPendente
              ? t("auth.status_desc_pendente")
              : perfil.motivo_rejeicao
                ? t("auth.conta_rejeitada_motivo", { motivo: perfil.motivo_rejeicao })
                : t("auth.status_desc_rejeitado_fallback")}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-center">
          <div className="text-xs text-muted-foreground">
            {t("auth.logado_como", { email: perfil.email })}
          </div>
          <Button variant="outline" size="sm" onClick={onSignOut}>
            {t("comum.sair")}
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
