-- Fase 18 — Alterações feitas PELO PORTAL entram no feed de Atualizações.
--
-- Até aqui o feed (public.atualizacoes) só recebia o diff da planilha Excel,
-- enviado pelo gerador do painel (sync-atualizacoes). Mudanças aplicadas no
-- portal (solicitação aprovada, edição do admin) ficavam só no histórico da
-- linha (calendario_linhas.comentarios) e nunca apareciam no feed.
--
-- Agora: cada evento novo em calendario_linhas.comentarios vira um item em
-- public.atualizacoes (id determinístico → idempotente). Inclui backfill dos
-- eventos que já existiam.
--
-- Fica de fora o recálculo automático de "DIA DA SEMANA" que acompanha a
-- mudança de data de live (derivado; só duplicaria o item da própria data).

create or replace function public._registrar_evento_portal(p_linha public.calendario_linhas, p_ev jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ies    text;
  v_campo  text := nullif(trim(coalesce(p_ev->>'campo_alterado', '')), '');
  v_de     text := p_ev->>'valor_anterior';
  v_para   text := p_ev->>'valor_novo';
  v_motivo text := nullif(trim(coalesce(p_ev->>'motivo', '')), '');
  v_tipo_ev text := coalesce(p_ev->>'tipo', '');
  v_quando timestamptz := coalesce((p_ev->>'criado_em')::timestamptz, now());
  d        jsonb := coalesce(p_linha.dados, '{}'::jsonb);
  v_aba    text;
  v_curso  text;
  v_sigla  text;
  v_escopo text;
  v_contexto text;
  v_tipo   text;
  v_titulo text;
  v_origem text;
begin
  select t.ies_codigo into v_ies from public.tenants t where t.id = p_linha.tenant_id;
  if v_ies is null or not exists (select 1 from public.ies_oficial i where i.codigo = v_ies) then
    return;
  end if;

  -- Exclusão de linha some com o histórico junto; só alterações chegam aqui.
  if v_tipo_ev = 'admin_delete' then
    return;
  end if;

  if v_campo ilike 'DIA DA SEMANA%' and coalesce(v_motivo, '') ilike '%recalculo automatico%' then
    return;
  end if;

  v_aba := case p_linha.aba::text
    when 'disciplinas'        then 'Disciplinas'
    when 'projeto_aplicacao'  then 'Projeto de Aplicação'
    when 'prova_substitutiva' then 'Prova Substitutiva'
    when 'fechamento'         then 'Fechamento de turmas'
    else p_linha.aba::text
  end;

  v_curso := nullif(trim(coalesce(d->>'CURSO', '')), '');
  v_sigla := nullif(trim(coalesce(d->>'SIGLA', '')), '');

  if p_linha.aba::text = 'disciplinas' then
    v_escopo := coalesce(nullif(trim(coalesce(d->>'DISCIPLINA', '')), ''),
                         nullif(trim(coalesce(d->>'CÓDIGO DA TURMA ', '')), ''));
    v_contexto := concat_ws(' · ', v_curso,
                            'Ano ' || p_linha.ano::text,
                            'Entrada ' || nullif(trim(coalesce(d->>'ENTRADA CAPTAÇÃO', '')), ''));
  elsif p_linha.aba::text = 'projeto_aplicacao' then
    v_escopo := coalesce('Turma ' || nullif(trim(coalesce(d->>'TURMA', '')), ''),
                         'Oferta ' || nullif(trim(coalesce(d->>'OFERTA', '')), ''));
    v_contexto := concat_ws(' · ', v_curso,
                            'Ano ' || p_linha.ano::text,
                            'Oferta ' || nullif(trim(coalesce(d->>'OFERTA', '')), ''));
  else
    v_escopo := coalesce('Oferta ' || nullif(trim(coalesce(d->>'OFERTA', '')), ''), 'Ano ' || p_linha.ano::text);
    v_contexto := concat_ws(' · ', 'Ano ' || p_linha.ano::text,
                            'Oferta ' || nullif(trim(coalesce(d->>'OFERTA', '')), ''));
  end if;
  v_escopo := coalesce(v_escopo, p_linha.chave_natural);

  v_tipo := case when coalesce(v_para, v_de, '') ~ '^\d{4}-\d{2}-\d{2}$' then 'data_alterada' else 'campo_alterado' end;
  v_titulo := coalesce(v_campo, 'Linha') || ' alterado — ' || v_escopo;
  v_origem := case v_tipo_ev
    when 'alteracao_solicitacao' then 'Alterado no portal por solicitação aprovada'
    when 'admin_edit'            then 'Alterado no portal pelo admin'
    else 'Alterado no portal'
  end;

  insert into public.atualizacoes
    (id, data, ies_codigo, tipo, aba, curso_sigla, curso_nome, titulo, descricao, detalhes, criado_em)
  values (
    'portal_' || p_linha.id::text || '_' || coalesce(p_ev->>'criado_em', v_quando::text) || '_' || coalesce(v_campo, ''),
    (v_quando at time zone 'America/Sao_Paulo')::date,
    v_ies,
    v_tipo,
    v_aba,
    v_sigla,
    v_curso,
    v_titulo,
    concat_ws(' · ', nullif(v_contexto, ''), v_origem) || coalesce('. Motivo: ' || v_motivo, ''),
    jsonb_strip_nulls(jsonb_build_object(
      'campo', v_campo,
      'de', p_ev->'valor_anterior',
      'para', p_ev->'valor_novo',
      'origem', 'portal',
      'evento', v_tipo_ev,
      'solicitacao_id', p_ev->>'solicitacao_id',
      'linha_id', p_linha.id
    )),
    v_quando
  )
  on conflict (id) do nothing;
end;
$$;

revoke all on function public._registrar_evento_portal(public.calendario_linhas, jsonb) from public, anon, authenticated;

create or replace function public.trg_calendario_linhas_para_atualizacoes()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  ev jsonb;
  antigos jsonb := case when tg_op = 'UPDATE' then coalesce(old.comentarios, '[]'::jsonb) else '[]'::jsonb end;
begin
  if jsonb_typeof(new.comentarios) <> 'array' then
    return new;
  end if;
  for ev in select value from jsonb_array_elements(new.comentarios) loop
    if not (antigos @> jsonb_build_array(ev)) then
      perform public._registrar_evento_portal(new, ev);
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists trg_calendario_linhas_para_atualizacoes on public.calendario_linhas;
create trigger trg_calendario_linhas_para_atualizacoes
  after insert or update of comentarios on public.calendario_linhas
  for each row execute function public.trg_calendario_linhas_para_atualizacoes();

-- Backfill: eventos que já estavam no histórico.
do $$
declare
  l public.calendario_linhas;
  ev jsonb;
begin
  for l in select * from public.calendario_linhas where jsonb_typeof(comentarios) = 'array' and jsonb_array_length(comentarios) > 0 loop
    for ev in select value from jsonb_array_elements(l.comentarios) loop
      perform public._registrar_evento_portal(l, ev);
    end loop;
  end loop;
end;
$$;
