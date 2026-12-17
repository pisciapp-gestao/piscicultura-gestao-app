-- ============================================================
-- 45. CORREÇÕES DA REVISÃO DE 17/12/2026 (as mais graves)
-- Rode no SQL Editor do Supabase. Pode rodar de novo sem estragar nada.
--
--  1) Ração lançada: ao corrigir, o lote tem que continuar sendo do mesmo tanque (antes o dono ou gerente
--     conseguia apontar o lançamento para um lote de OUTRA fazenda, mexendo direto no banco).
--  2) "Quem lançou" (registrado_por) não muda depois de gravado, em nenhum lançamento.
--  3) Transferência: sair mais peixe do que o app estima só vale quando o tanque é esvaziado
--     (a contagem na hora é a certa). Sem esvaziar, recusa: os peixes estariam saindo do nada.
-- ============================================================

-- 1) ração: a correção pelo dono/gerente agora confere lote e tanque, como na hora de lançar
drop policy if exists racao_consumo_update on racao_consumo;
create policy racao_consumo_update on racao_consumo for update
  using (current_papel() in ('dono','gerente') and tem_acesso_tanque(tanque_id))
  with check (current_papel() in ('dono','gerente') and tem_acesso_tanque(tanque_id)
              and exists (select 1 from lotes l where l.id = racao_consumo.lote_id and l.tanque_id = racao_consumo.tanque_id));

-- 2) quem lançou fica gravado para sempre (vale também para funções do próprio banco)
create or replace function lancamento_quem_lancou_fixo() returns trigger
language plpgsql set search_path = public as $$
begin
  -- exceção: a conta de quem lançou foi apagada e o banco limpa o campo sozinho (povoamentos: on delete set null)
  if new.registrado_por is distinct from old.registrado_por
     and not (new.registrado_por is null and not exists (select 1 from usuarios where id = old.registrado_por)) then
    raise exception 'Não dá para trocar quem fez o lançamento';
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['racao_consumo', 'biometrias', 'mortalidade', 'despescas', 'manejos', 'qualidade_agua', 'povoamentos', 'transferencias'] loop
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t and column_name = 'registrado_por') then
      execute format('drop trigger if exists trg_quem_lancou_fixo on %I', t);
      execute format('create trigger trg_quem_lancou_fixo before update of registrado_por on %I for each row execute function lancamento_quem_lancou_fixo()', t);
    end if;
  end loop;
end $$;
revoke execute on function lancamento_quem_lancou_fixo() from public, anon, authenticated;

-- 3) transferência: mais peixe do que o estimado só esvaziando o tanque (mesma função do sql/37 + essa conferência)
create or replace function registrar_transferencia(p_grupo uuid, p_lote_origem uuid, p_data date, p_destinos jsonb, p_esvaziou boolean)
returns int
language plpgsql security definer set search_path = public as $$
declare
  o lotes; d jsonb; v_tq uuid; v_qtd int; v_pm numeric; v_tipo text; v_dest lotes;
  v_vivos int; v_total int := 0; v_kg_total numeric := 0; v_racao numeric; v_criou boolean;
  v_vivos_dest int; v_pm_dest numeric; v_bio_o uuid; v_bio_d uuid; v_n int := 0; v_id uuid;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta primeiro'; end if;
  p_esvaziou := coalesce(p_esvaziou, false);
  if current_papel() is distinct from 'dono' and current_papel() is distinct from 'gerente' then
    raise exception 'Só o dono e o gerente lançam transferência';
  end if;
  if exists (select 1 from transferencias where grupo = p_grupo) then return 0; end if;   -- reenvio: já foi gravada
  select * into o from lotes where id = p_lote_origem for update;
  if o.id is null or not tem_acesso_tanque(o.tanque_id) then raise exception 'Lote de origem não encontrado'; end if;
  if not o.ativo then raise exception 'Este lote já foi encerrado'; end if;
  if p_data is null or p_data > hoje_local() then raise exception 'A data não pode ser no futuro'; end if;
  if p_data < o.data_entrada then raise exception 'A data é antes da entrada dos peixes neste tanque (%)', to_char(o.data_entrada, 'DD/MM/YYYY'); end if;
  if jsonb_typeof(p_destinos) is distinct from 'array' or jsonb_array_length(p_destinos) = 0 then raise exception 'Escolha para onde vão os peixes'; end if;
  if jsonb_array_length(p_destinos) > 20 then raise exception 'No máximo 20 tanques por vez'; end if;

  for d in select * from jsonb_array_elements(p_destinos) loop
    v_qtd := (d->>'quantidade')::int; v_pm := (d->>'peso_medio_kg')::numeric;
    if v_qtd is null or v_qtd <= 0 then raise exception 'Informe quantos peixes vão para cada tanque'; end if;
    if v_pm is null or v_pm <= 0 or v_pm > 20 then raise exception 'Informe o peso médio de cada tanque'; end if;
    v_total := v_total + v_qtd; v_kg_total := v_kg_total + v_qtd * v_pm;
  end loop;

  v_vivos := vivos_lote(o.id);
  if v_total > v_vivos and not coalesce(p_esvaziou, false) then
    raise exception 'Saem % peixes, mas o app estima % no tanque. Se a contagem está certa, marque que o tanque ficou vazio.', v_total, v_vivos;
  end if;
  -- ração acumulada na origem que ainda não foi repassada: dada aqui + herdada − já repassada
  v_racao := coalesce((select sum(quantidade_kg) from racao_consumo where lote_id = o.id), 0)
           + coalesce((select sum(racao_kg) from transferencias where lote_destino = o.id), 0)
           - coalesce((select sum(racao_kg) from transferencias where lote_origem = o.id), 0);
  v_racao := greatest(0, v_racao);

  -- a pesagem da transferência vale como biometria da origem (os peixes saíram dela)
  if not p_esvaziou then
    v_bio_o := gen_random_uuid();
    insert into biometrias (id, uuid_local, lote_id, data, peso_amostra_kg, quantidade_amostrada, registrado_por)
    values (v_bio_o, gen_random_uuid(), o.id, p_data, round(v_kg_total, 3), v_total, auth.uid());
  end if;

  for d in select * from jsonb_array_elements(p_destinos) loop
    v_tq := (d->>'tanque_id')::uuid; v_qtd := (d->>'quantidade')::int; v_pm := (d->>'peso_medio_kg')::numeric;
    if v_tq = o.tanque_id then raise exception 'O destino não pode ser o mesmo tanque'; end if;
    if not exists (select 1 from tanques where id = v_tq and fazenda_id = current_fazenda()) or not tem_acesso_tanque(v_tq) then
      raise exception 'Tanque de destino não encontrado';
    end if;
    v_criou := false; v_bio_d := null;
    select * into v_dest from lotes where tanque_id = v_tq and ativo order by data_entrada desc, criado_em desc limit 1 for update;
    if v_dest.id is null then
      v_tipo := coalesce(nullif(d->>'tipo', ''), o.tipo);
      if v_tipo not in ('bercario', 'alevinagem', 'recria', 'engorda') then raise exception 'Fase inválida'; end if;
      insert into lotes (tanque_id, tipo, especie, data_entrada, quantidade_inicial, peso_inicial_kg, ativo)
      values (v_tq, v_tipo, o.especie, p_data, v_qtd, greatest(0.01, round(v_qtd * v_pm, 2)), true)
      returning * into v_dest;
      v_criou := true;
    else
      -- junta no lote que já está lá: a pesagem nova é a média dos dois grupos
      v_vivos_dest := vivos_lote(v_dest.id);
      v_pm_dest := coalesce((select b.peso_amostra_kg / nullif(b.quantidade_amostrada, 0) from biometrias b
                             where b.lote_id = v_dest.id order by b.data desc, b.criado_em desc limit 1),
                            v_dest.peso_inicial_kg / nullif(v_dest.quantidade_inicial, 0));
      update lotes set quantidade_inicial = quantidade_inicial + v_qtd,
                       peso_inicial_kg = round(peso_inicial_kg + v_qtd * v_pm, 2)
        where id = v_dest.id;
      if v_vivos_dest > 0 and v_pm_dest is not null then
        v_bio_d := gen_random_uuid();
        insert into biometrias (id, uuid_local, lote_id, data, peso_amostra_kg, quantidade_amostrada, registrado_por)
        values (v_bio_d, gen_random_uuid(), v_dest.id, p_data, round(v_vivos_dest * v_pm_dest + v_qtd * v_pm, 3), v_vivos_dest + v_qtd, auth.uid());
      end if;
    end if;
    insert into transferencias (grupo, fazenda_id, data, lote_origem, lote_destino, quantidade, peso_medio_kg, racao_kg,
                                criou_lote, encerrou_origem, bio_origem, bio_destino, registrado_por)
    values (p_grupo, current_fazenda(), p_data, o.id, v_dest.id, v_qtd, v_pm,
            round(v_racao * v_qtd / greatest(v_vivos, v_total), 3), v_criou, p_esvaziou, v_bio_o, v_bio_d, auth.uid());
    v_n := v_n + 1;
  end loop;

  if p_esvaziou then update lotes set ativo = false where id = o.id; end if;
  return v_n;
end $$;
revoke execute on function registrar_transferencia(uuid, uuid, date, jsonb, boolean) from public, anon;
grant execute on function registrar_transferencia(uuid, uuid, date, jsonb, boolean) to authenticated;
