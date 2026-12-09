// Fase 15 — CRUD de IES oficial. Bruna (18/09): "311 hoje aparece como
// PUCPR Digital, mas deveria ser PUCPR_pós". Admin global cadastra o
// mapeamento canonico codigo IES -> nome oficial pra ser usado em todas
// as exportacoes futuras (Assist, Liceu, relatorios).

import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/contexts/tenant";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Pencil, Plus, Trash2, Loader2, Building2 } from "lucide-react";
import { useT } from "@/contexts/i18n";

export const Route = createFileRoute("/_authenticated/admin/ies")({
  head: () => ({ meta: [{ title: "IES — Admin" }] }),
  component: AdminIesPage,
});

interface IesRow {
  codigo: string;
  nome: string;
  slug: string | null;
  observacoes: string | null;
  atualizado_em: string;
}

function AdminIesPage() {
  const { perfil } = useTenant();
  const { t } = useT();
  const qc = useQueryClient();
  const [editando, setEditando] = useState<IesRow | null>(null);
  const [criando, setCriando] = useState(false);

  const { data: rows } = useQuery({
    queryKey: ["ies-oficial"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ies_oficial" as never)
        .select("codigo, nome, slug, observacoes, atualizado_em")
        .order("codigo");
      if (error) throw error;
      return (data ?? []) as unknown as IesRow[];
    },
    enabled: !!perfil?.admin_global,
  });

  const remover = useMutation({
    mutationFn: async (codigo: string) => {
      const { error } = await supabase.from("ies_oficial" as never).delete().eq("codigo", codigo);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("admin_ies.removido") ?? "IES removida");
      qc.invalidateQueries({ queryKey: ["ies-oficial"] });
    },
    onError: (err) => toast.error(t("comum.erro"), { description: err instanceof Error ? err.message : String(err) }),
  });

  if (!perfil?.admin_global) {
    return (
      <Card>
        <CardContent className="pt-6 text-sm text-muted-foreground">
          {t("admin_ies.so_admin") ?? "Área restrita a administradores globais."}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("admin_ies.titulo") ?? "IES oficiais"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("admin_ies.subtitulo") ?? "Mapeamento canônico de código IES para nome oficial, usado em todas as exportações."}
          </p>
        </div>
        <Button onClick={() => setCriando(true)}>
          <Plus className="mr-2 h-4 w-4" />
          {t("admin_ies.nova") ?? "Nova IES"}
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4" />
            {t("admin_ies.cadastradas") ?? "Cadastradas"} ({rows?.length ?? 0})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {(rows?.length ?? 0) === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              {t("admin_ies.sem_dados") ?? "Nenhuma IES cadastrada ainda."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="p-2">{t("admin_ies.col_codigo") ?? "Código"}</th>
                    <th className="p-2">{t("admin_ies.col_nome") ?? "Nome oficial"}</th>
                    <th className="p-2">{t("admin_ies.col_slug") ?? "Slug"}</th>
                    <th className="p-2">{t("admin_ies.col_observacoes") ?? "Observações"}</th>
                    <th className="p-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {rows?.map((r) => (
                    <tr key={r.codigo} className="border-t hover:bg-muted/20">
                      <td className="p-2 font-mono text-xs">{r.codigo}</td>
                      <td className="p-2 text-xs font-medium">{r.nome}</td>
                      <td className="p-2 text-xs text-muted-foreground">{r.slug ?? "—"}</td>
                      <td className="p-2 text-xs text-muted-foreground">{r.observacoes ?? "—"}</td>
                      <td className="p-2 text-right">
                        <Button variant="ghost" size="sm" onClick={() => setEditando(r)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost" size="sm"
                          onClick={() => {
                            if (window.confirm(`${t("admin_ies.confirmar_remover") ?? "Remover a IES"} ${r.codigo}?`)) {
                              remover.mutate(r.codigo);
                            }
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {(editando || criando) && (
        <IesForm
          valor={editando}
          onFechar={() => { setEditando(null); setCriando(false); }}
          onSalvo={() => {
            qc.invalidateQueries({ queryKey: ["ies-oficial"] });
            setEditando(null); setCriando(false);
          }}
        />
      )}
    </div>
  );
}

function IesForm({
  valor, onFechar, onSalvo,
}: { valor: IesRow | null; onFechar: () => void; onSalvo: () => void }) {
  const { t } = useT();
  const [codigo, setCodigo] = useState(valor?.codigo ?? "");
  const [nome, setNome] = useState(valor?.nome ?? "");
  const [slug, setSlug] = useState(valor?.slug ?? "");
  const [observacoes, setObservacoes] = useState(valor?.observacoes ?? "");

  const salvar = useMutation({
    mutationFn: async () => {
      const payload = {
        codigo: codigo.trim(),
        nome: nome.trim(),
        slug: slug.trim() || null,
        observacoes: observacoes.trim() || null,
      };
      if (!payload.codigo || !payload.nome) {
        throw new Error(t("admin_ies.campo_obrigatorio") ?? "Código e nome são obrigatórios.");
      }
      if (valor) {
        const { error } = await supabase.from("ies_oficial" as never).update({
          nome: payload.nome, slug: payload.slug, observacoes: payload.observacoes,
        } as never).eq("codigo", valor.codigo);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("ies_oficial" as never).insert(payload as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(valor ? (t("admin_ies.atualizado") ?? "Atualizado") : (t("admin_ies.criado") ?? "IES criada"));
      onSalvo();
    },
    onError: (err) => toast.error(t("comum.erro"), { description: err instanceof Error ? err.message : String(err) }),
  });

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFechar(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {valor ? (t("admin_ies.titulo_editar") ?? "Editar IES") : (t("admin_ies.titulo_nova") ?? "Nova IES")}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              {t("admin_ies.col_codigo") ?? "Código"}
            </label>
            <Input value={codigo} onChange={(e) => setCodigo(e.target.value)} disabled={!!valor} placeholder="311" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              {t("admin_ies.col_nome") ?? "Nome oficial"}
            </label>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="PUCPR_pós" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              {t("admin_ies.col_slug") ?? "Slug"}
            </label>
            <Input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="pucpr-pos" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              {t("admin_ies.col_observacoes") ?? "Observações"}
            </label>
            <Textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={2} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>{t("comum.cancelar") ?? "Cancelar"}</Button>
          <Button onClick={() => salvar.mutate()} disabled={salvar.isPending || !codigo.trim() || !nome.trim()}>
            {salvar.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t("comum.salvando") ?? "Salvando…"}</> : (t("comum.salvar") ?? "Salvar")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
