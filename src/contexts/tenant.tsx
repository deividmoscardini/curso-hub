import { createContext, useContext } from "react";

export type PapelTenant =
  | "owner"
  | "aprovador"
  | "editor"
  | "solicitante_interno"
  | "solicitante_externo"
  | "visualizador";

export type StatusUsuario = "pendente" | "aprovado" | "rejeitado";

export interface Perfil {
  id: string;
  nome: string;
  email: string;
  admin_global: boolean;
  status: StatusUsuario;
  motivo_rejeicao: string | null;
}

export interface Membro {
  tenant_id: string;
  papel: PapelTenant;
  tenants: { id: string; slug: string; nome: string; brand_slug: string } | null;
}

export interface TenantCtx {
  /**
   * Produto único em foco: preenchido só quando o filtro resulta em
   * exatamente um produto (um marcado, ou o usuário só tem um). Com
   * vários produtos no filtro fica null — telas que editam um produto
   * só pedem a escolha na própria tela (ver SeletorProdutoUnico).
   */
  tenantId: string | null;
  /** Produtos efetivamente no filtro: os marcados, ou todos se nenhum. */
  tenantIds: string[];
  /** Produtos marcados no filtro da barra lateral ([] = todos). */
  selecionados: string[];
  setSelecionados: (ids: string[]) => void;
  tenants: Membro[];
  perfil: Perfil | null;
  /** Papel no produto em foco; sem foco, o papel mais alto entre os do filtro. */
  papel: PapelTenant | null;
  loading: boolean;
}

// Modulo isolado do route.tsx pra garantir que so exista UMA instancia do
// contexto — se ficasse dentro de route.tsx, cada chunk de rota filha
// poderia acabar com sua propria copia por conta do code-splitting do
// TanStack Router / Vite.
export const TenantContext = createContext<TenantCtx>({
  tenantId: null,
  tenantIds: [],
  selecionados: [],
  setSelecionados: () => {},
  tenants: [],
  perfil: null,
  papel: null,
  loading: true,
});

export const useTenant = () => useContext(TenantContext);

const ORDEM_PAPEL: PapelTenant[] = [
  "owner",
  "aprovador",
  "editor",
  "solicitante_interno",
  "solicitante_externo",
  "visualizador",
];

export function papelMaisAlto(papeis: PapelTenant[]): PapelTenant | null {
  for (const p of ORDEM_PAPEL) if (papeis.includes(p)) return p;
  return null;
}

/** Nome do produto pelo id, a partir da lista de membros do contexto. */
export function nomeDoProduto(tenants: Membro[], id: string): string {
  return tenants.find((m) => m.tenant_id === id)?.tenants?.nome ?? id;
}
