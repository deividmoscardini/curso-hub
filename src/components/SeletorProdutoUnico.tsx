import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTenant } from "@/contexts/tenant";
import { useT } from "@/contexts/i18n";

/**
 * Para telas que agem sobre UM produto (nova solicitação, admin do
 * calendário) quando o filtro da barra lateral tem vários. Lista só os
 * produtos do filtro atual.
 */
export function SeletorProdutoUnico({
  valor,
  onChange,
  compacto = false,
}: {
  valor: string | null;
  onChange: (id: string) => void;
  compacto?: boolean;
}) {
  const { tenantIds, tenants } = useTenant();
  const { t } = useT();
  const opcoes = tenants.filter((m) => tenantIds.includes(m.tenant_id));

  const select = (
    <Select value={valor ?? undefined} onValueChange={onChange}>
      <SelectTrigger className={compacto ? "h-8 w-64 text-xs" : "w-full sm:w-80"}>
        <SelectValue placeholder={t("produtos_filtro.escolha_um")} />
      </SelectTrigger>
      <SelectContent>
        {opcoes.map((m) => (
          <SelectItem key={m.tenant_id} value={m.tenant_id}>
            {m.tenants?.nome ?? m.tenant_id}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  if (compacto) return select;
  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <p className="text-sm text-muted-foreground">{t("produtos_filtro.escolha_um_desc")}</p>
        {select}
      </CardContent>
    </Card>
  );
}
