-- Fase 19 — Fila de Abertura de turmas (insumo para o Registro Acadêmico).
--
-- curriculos_oferta: o CURRÍCULO (ex.: "jan/24") muda por oferta e não
--   existe na planilha; é preenchido à mão (na fila ou na solicitação de
--   novo curso). Chave: produto + código do curso + ano + entrada.
-- registro_lotes: cada arquivo gerado para o Registro (com o CSV, para
--   baixar de novo).
-- registro_turmas_enviadas: última versão enviada de cada par turma × curso.
--   Nova = não está aqui; Alterada = datas/currículo/tipo diferentes do
--   que foi enviado; Enviada = igual.

create table if not exists public.curriculos_oferta (
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  cod_curso     text not null,
  ano           int  not null,
  entrada       text not null,
  curriculo     text not null check (length(trim(curriculo)) > 0),
  atualizado_por uuid references public.perfis(id),
  atualizado_em timestamptz not null default now(),
  primary key (tenant_id, cod_curso, ano, entrada)
);

create table if not exists public.registro_lotes (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid references public.tenants(id) on delete set null,
  criado_por    uuid references public.perfis(id),
  criado_em     timestamptz not null default now(),
  qtd_linhas    int  not null,
  arquivo_nome  text not null,
  -- Conteúdo do CSV em texto (a codificação Windows-1252 é aplicada no
  -- download). null quando o lote só marcou turmas como já enviadas.
  conteudo_csv  text,
  so_marcacao   boolean not null default false
);

create table if not exists public.registro_turmas_enviadas (
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  turma         text not null,
  cod_curso     text not null,
  dt_inicio     date,
  dt_fim        date,
  curriculo     text,
  tipo          text,
  lote_id       uuid references public.registro_lotes(id) on delete set null,
  enviado_por   uuid references public.perfis(id),
  enviado_em    timestamptz not null default now(),
  primary key (tenant_id, turma, cod_curso)
);

alter table public.curriculos_oferta enable row level security;
alter table public.registro_lotes enable row level security;
alter table public.registro_turmas_enviadas enable row level security;

do $$
declare tb text;
begin
  foreach tb in array array['curriculos_oferta', 'registro_turmas_enviadas'] loop
    execute format('drop policy if exists %I on public.%I', tb || '_read', tb);
    execute format($p$create policy %I on public.%I for select using (
      eh_admin_global() or tem_papel_no_tenant(tenant_id, array['owner','aprovador','editor']::papel_tenant[]))$p$, tb || '_read', tb);
    execute format('drop policy if exists %I on public.%I', tb || '_write', tb);
    execute format($p$create policy %I on public.%I for all using (
      eh_admin_global() or tem_papel_no_tenant(tenant_id, array['owner','editor']::papel_tenant[]))
      with check (eh_admin_global() or tem_papel_no_tenant(tenant_id, array['owner','editor']::papel_tenant[]))$p$, tb || '_write', tb);
  end loop;
end $$;

drop policy if exists registro_lotes_read on public.registro_lotes;
create policy registro_lotes_read on public.registro_lotes for select using (
  eh_admin_global() or (tenant_id is not null and tem_papel_no_tenant(tenant_id, array['owner','aprovador','editor']::papel_tenant[])));
drop policy if exists registro_lotes_insert on public.registro_lotes;
create policy registro_lotes_insert on public.registro_lotes for insert with check (
  eh_admin_global() or (tenant_id is not null and tem_papel_no_tenant(tenant_id, array['owner','editor']::papel_tenant[])));
