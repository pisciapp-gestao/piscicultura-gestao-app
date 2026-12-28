-- ============================================================
-- 48. CÓPIA DE SEGURANÇA COMPLETA
-- Rode no SQL Editor do Supabase (depois do 01 a 47). Pode rodar de novo sem estragar nada.
-- A importação da cópia (Mais > Cópia de segurança) não devolvia:
--   * as rações (sql/39) - e, se elas tivessem sido apagadas, a importação inteira falhava,
--     porque cada trato, compra e contagem aponta para a ração;
--   * os povoamentos extras (sql/40);
--   * as transferências entre tanques (sql/37) - o lote de origem voltava com peixes a mais.
-- Agora volta tudo. Nada muda nas tabelas: só a função de importar.
-- ============================================================

create or replace function importar_copia(p_copia jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_f uuid := current_fazenda();
  t jsonb := coalesce(p_copia->'tabelas', '{}'::jsonb);
  v_origem uuid;
  n int; out jsonb := '{}'::jsonb;
  v_novos uuid[];  -- lotes que esta importação recriou
begin
  if current_papel() is distinct from 'dono' then raise exception 'Apenas o dono importa a cópia dos dados'; end if;
  if jsonb_typeof(t) <> 'object' then raise exception 'Arquivo inválido: não é uma cópia do app'; end if;
  v_origem := nullif(t->'fazendas'->0->>'id', '')::uuid;
  if v_origem is not null and v_origem <> v_f then
    raise exception 'Esta cópia é de outra fazenda. Só dá para importar a cópia da sua própria fazenda.';
  end if;

  insert into tanques select r.* from jsonb_populate_recordset(null::tanques, coalesce(t->'tanques', '[]')) r
    where r.fazenda_id = v_f on conflict do nothing;
  get diagnostics n = row_count; out := out || jsonb_build_object('tanques', n);

  -- rações (sql/39): antes de tratos, compras e contagens, que apontam para elas
  if to_regclass('public.racoes') is not null then
    insert into racoes select r.* from jsonb_populate_recordset(null::racoes, coalesce(t->'racoes', '[]')) r
      where r.fazenda_id = v_f on conflict do nothing;
    get diagnostics n = row_count; out := out || jsonb_build_object('racoes', n);
  end if;

  with ins as (
    insert into lotes select r.* from jsonb_populate_recordset(null::lotes, coalesce(t->'lotes', '[]')) r
      where exists (select 1 from tanques x where x.id = r.tanque_id and x.fazenda_id = v_f) on conflict do nothing
    returning id)
  select coalesce(array_agg(id), '{}') into v_novos from ins;
  out := out || jsonb_build_object('lotes', cardinality(v_novos));

  -- povoamentos extras (sql/40): o gatilho soma no lote ao entrar. O lote recriado agora já veio da cópia
  -- com o total, então nele a soma é desfeita logo em seguida (lote que já existia recebe a soma, que é o certo).
  if to_regclass('public.povoamentos') is not null then
    insert into povoamentos select r.* from jsonb_populate_recordset(null::povoamentos, coalesce(t->'povoamentos', '[]')) r
      where exists (select 1 from lotes l join tanques x on x.id = l.tanque_id where l.id = r.lote_id and x.fazenda_id = v_f)
        and (r.registrado_por is null or exists (select 1 from usuarios u where u.id = r.registrado_por and u.fazenda_id = v_f))
      on conflict do nothing;
    get diagnostics n = row_count; out := out || jsonb_build_object('povoamentos', n);
    update lotes l set quantidade_inicial = l.quantidade_inicial - s.q, peso_inicial_kg = l.peso_inicial_kg - s.p
      from (select lote_id, sum(quantidade) q, sum(peso_total_kg) p from povoamentos where lote_id = any(v_novos) group by lote_id) s
      where l.id = s.lote_id;
  end if;

  -- transferências (sql/37): entram na conta de peixes vivos e no custo da ração
  if to_regclass('public.transferencias') is not null then
    insert into transferencias select r.* from jsonb_populate_recordset(null::transferencias, coalesce(t->'transferencias', '[]')) r
      where r.fazenda_id = v_f
        and exists (select 1 from lotes l join tanques x on x.id = l.tanque_id where l.id = r.lote_origem and x.fazenda_id = v_f)
        and exists (select 1 from lotes l join tanques x on x.id = l.tanque_id where l.id = r.lote_destino and x.fazenda_id = v_f)
        and exists (select 1 from usuarios u where u.id = r.registrado_por and u.fazenda_id = v_f)
      on conflict do nothing;
    get diagnostics n = row_count; out := out || jsonb_build_object('transferencias', n);
  end if;

  insert into usuario_tanques select r.* from jsonb_populate_recordset(null::usuario_tanques, coalesce(t->'usuario_tanques', '[]')) r
    where exists (select 1 from tanques x where x.id = r.tanque_id and x.fazenda_id = v_f)
      and exists (select 1 from usuarios u where u.id = r.usuario_id and u.fazenda_id = v_f) on conflict do nothing;
  get diagnostics n = row_count; out := out || jsonb_build_object('usuario_tanques', n);

  insert into biometrias select r.* from jsonb_populate_recordset(null::biometrias, coalesce(t->'biometrias', '[]')) r
    where exists (select 1 from lotes l join tanques x on x.id = l.tanque_id where l.id = r.lote_id and x.fazenda_id = v_f)
      and exists (select 1 from usuarios u where u.id = r.registrado_por and u.fazenda_id = v_f) on conflict do nothing;
  get diagnostics n = row_count; out := out || jsonb_build_object('biometrias', n);

  insert into mortalidade select r.* from jsonb_populate_recordset(null::mortalidade, coalesce(t->'mortalidade', '[]')) r
    where exists (select 1 from lotes l join tanques x on x.id = l.tanque_id where l.id = r.lote_id and x.fazenda_id = v_f)
      and exists (select 1 from usuarios u where u.id = r.registrado_por and u.fazenda_id = v_f) on conflict do nothing;
  get diagnostics n = row_count; out := out || jsonb_build_object('mortalidade', n);

  insert into despescas select r.* from jsonb_populate_recordset(null::despescas, coalesce(t->'despescas', '[]')) r
    where exists (select 1 from lotes l join tanques x on x.id = l.tanque_id where l.id = r.lote_id and x.fazenda_id = v_f)
      and exists (select 1 from usuarios u where u.id = r.registrado_por and u.fazenda_id = v_f) on conflict do nothing;
  get diagnostics n = row_count; out := out || jsonb_build_object('despescas', n);

  -- venda na despesca (sql/28): só da própria fazenda; a fazenda é conferida de novo pelo gatilho da tabela
  if to_regclass('public.despesca_vendas') is not null then
    insert into despesca_vendas select r.* from jsonb_populate_recordset(null::despesca_vendas, coalesce(t->'despesca_vendas', '[]')) r
      where r.fazenda_id = v_f and exists (select 1 from despescas d where d.uuid_local = r.despesca_uuid) on conflict do nothing;
    get diagnostics n = row_count; out := out || jsonb_build_object('despesca_vendas', n);
  end if;

  insert into manejos select r.* from jsonb_populate_recordset(null::manejos, coalesce(t->'manejos', '[]')) r
    where exists (select 1 from lotes l join tanques x on x.id = l.tanque_id where l.id = r.lote_id and x.fazenda_id = v_f)
      and exists (select 1 from usuarios u where u.id = r.registrado_por and u.fazenda_id = v_f) on conflict do nothing;
  get diagnostics n = row_count; out := out || jsonb_build_object('manejos', n);

  insert into qualidade_agua select r.* from jsonb_populate_recordset(null::qualidade_agua, coalesce(t->'qualidade_agua', '[]')) r
    where exists (select 1 from tanques x where x.id = r.tanque_id and x.fazenda_id = v_f)
      and exists (select 1 from usuarios u where u.id = r.registrado_por and u.fazenda_id = v_f) on conflict do nothing;
  get diagnostics n = row_count; out := out || jsonb_build_object('qualidade_agua', n);

  insert into custos_lote select r.* from jsonb_populate_recordset(null::custos_lote, coalesce(t->'custos_lote', '[]')) r
    where exists (select 1 from lotes l join tanques x on x.id = l.tanque_id where l.id = r.lote_id and x.fazenda_id = v_f) on conflict do nothing;
  get diagnostics n = row_count; out := out || jsonb_build_object('custos_lote', n);

  insert into despesas_gerais select r.* from jsonb_populate_recordset(null::despesas_gerais, coalesce(t->'despesas_gerais', '[]')) r
    where r.fazenda_id = v_f and (r.registrado_por is null or exists (select 1 from usuarios u where u.id = r.registrado_por and u.fazenda_id = v_f)) on conflict do nothing;
  get diagnostics n = row_count; out := out || jsonb_build_object('despesas_gerais', n);

  insert into racao_consumo select r.* from jsonb_populate_recordset(null::racao_consumo, coalesce(t->'racao_consumo', '[]')) r
    where exists (select 1 from lotes l join tanques x on x.id = l.tanque_id where l.id = r.lote_id and l.tanque_id = r.tanque_id and x.fazenda_id = v_f)
      and exists (select 1 from usuarios u where u.id = r.registrado_por and u.fazenda_id = v_f) on conflict do nothing;
  get diagnostics n = row_count; out := out || jsonb_build_object('racao_consumo', n);

  insert into racao_estoque select r.* from jsonb_populate_recordset(null::racao_estoque, coalesce(t->'racao_estoque', '[]')) r
    where r.fazenda_id = v_f on conflict do nothing;
  get diagnostics n = row_count; out := out || jsonb_build_object('racao_estoque', n);

  insert into racao_contagens select r.* from jsonb_populate_recordset(null::racao_contagens, coalesce(t->'racao_contagens', '[]')) r
    where r.fazenda_id = v_f and (r.registrado_por is null or exists (select 1 from usuarios u where u.id = r.registrado_por and u.fazenda_id = v_f))
    on conflict do nothing;
  get diagnostics n = row_count; out := out || jsonb_build_object('racao_contagens', n);

  return out;
end $$;
