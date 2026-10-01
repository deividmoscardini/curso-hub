-- Fase 15 — Tabela de referencia codigo IES -> nome oficial.
--
-- Bruna (18/09): "311 hoje aparece como PUCPR Digital, mas deveria ser
-- PUCPR_pós". Hoje `tenants.nome` concentra tanto o nome mostrado no
-- portal quanto o "nome oficial" usado nas integracoes (planilhas,
-- comunicacao, Liceu). Isso misturou os dois papeis e permitiu que o
-- nome de exibicao evoluisse sem o nome oficial.
--
-- Separamos agora: `ies_oficial` eh fonte da verdade pro CODIGO IES
-- (ex.: 311) e seu nome oficial. `tenants.ies_codigo` passa a apontar
-- pra la (FK opcional pra nao quebrar tenants antigos).

create table public.ies_oficial (
  codigo text primary key,
  nome text not null,
  slug text unique,
  observacoes text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

comment on table public.ies_oficial is
  'Fonte oficial de codigo IES -> nome. Usado em exportacoes (Assist, Liceu) e no cadastro de tenants.';

create index idx_ies_oficial_nome on public.ies_oficial using gin (to_tsvector('simple', nome));

-- FK opcional em tenants. Nao botamos NOT NULL agora pra permitir
-- transicao suave: cada tenant pode apontar pra uma IES oficial no seu
-- tempo. Depois do backfill podemos endurecer.
alter table public.tenants
  add column ies_codigo text references public.ies_oficial(codigo)
    on update cascade on delete set null;

create index idx_tenants_ies_codigo on public.tenants(ies_codigo);

-- Trigger pra manter atualizado_em correto.
create or replace function public.ies_oficial_touch() returns trigger
language plpgsql as $$
begin
  new.atualizado_em = now();
  return new;
end;
$$;

create trigger trg_ies_oficial_touch
  before update on public.ies_oficial
  for each row execute function public.ies_oficial_touch();

-- RLS: qualquer usuario autenticado pode LER (precisa pra popular
-- selects, exportacoes etc.). Mutacoes so admin global.
alter table public.ies_oficial enable row level security;

create policy ies_oficial_read_all on public.ies_oficial
  for select to authenticated using (true);

create policy ies_oficial_write_admin on public.ies_oficial
  for all to authenticated
  using (exists (select 1 from public.perfis where id = auth.uid() and admin_global = true))
  with check (exists (select 1 from public.perfis where id = auth.uid() and admin_global = true));

-- Seed inicial com os codigos que a Bruna citou e os que ja temos no
-- sistema. Codigos sao strings pra permitir prefixos (ex.: 'PRE-123').
insert into public.ies_oficial (codigo, nome, slug) values
  ('311', 'PUCPR_pós', 'pucpr-pos'),
  ('411', '411 PUC RIO COLLAB', 'puc-rio-collab')
on conflict (codigo) do nothing;

-- Backfill: tenants cujo nome bate com um nome oficial ja viram vinculados.
update public.tenants t
set ies_codigo = i.codigo
from public.ies_oficial i
where t.nome = i.nome and t.ies_codigo is null;
