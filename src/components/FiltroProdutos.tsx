import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { useTenant } from "@/contexts/tenant";
import { useT } from "@/contexts/i18n";

/**
 * Filtro de produtos da barra lateral (portal whitelabel). Múltipla
 * escolha; nenhum marcado = todos os produtos do usuário.
 */
export function FiltroProdutos() {
  const { tenants, selecionados, setSelecionados } = useTenant();
  const { t } = useT();
  if (tenants.length === 0) return null;

  const rotulo =
    selecionados.length === 0
      ? t("produtos_filtro.todos")
      : selecionados.length === 1
        ? (tenants.find((m) => m.tenant_id === selecionados[0])?.tenants?.nome ?? "1")
        : t("produtos_filtro.n_produtos", { n: selecionados.length });

  const alternar = (id: string, marcado: boolean) => {
    const novo = marcado ? [...selecionados, id] : selecionados.filter((s) => s !== id);
    // Marcar todos equivale a "todos": guarda vazio pra novos produtos
    // entrarem no filtro automaticamente.
    setSelecionados(novo.length === tenants.length ? [] : novo);
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        {/* text-foreground explícito: dentro da sidebar o botão herdaria a cor
            clara do texto da barra sobre o fundo claro do botão (invisível). */}
        <Button variant="outline" size="sm" className="h-8 w-full justify-between text-xs font-normal text-foreground">

          <span className="truncate">{rotulo}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2 text-xs">
          <span className="font-medium">{t("produtos_filtro.titulo")}</span>
          {selecionados.length > 0 && (
            <button
              type="button"
              className="text-primary hover:underline"
              onClick={() => setSelecionados([])}
            >
              {t("produtos_filtro.limpar")}
            </button>
          )}
        </div>
        <ul className="max-h-72 overflow-y-auto py-1">
          {tenants.map((m) => {
            const marcado = selecionados.includes(m.tenant_id);
            return (
              <li key={m.tenant_id}>
                <label className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-muted">
                  <Checkbox checked={marcado} onCheckedChange={(v) => alternar(m.tenant_id, v === true)} />
                  <span className="truncate">{m.tenants?.nome ?? m.tenant_id}</span>
                </label>
              </li>
            );
          })}
        </ul>
        <div className="border-t px-3 py-2 text-[11px] text-muted-foreground">
          {t("produtos_filtro.dica")}
        </div>
      </PopoverContent>
    </Popover>
  );
}
