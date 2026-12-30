-- ============================================================
-- 49. ÁGUA: DUREZA, ALCALINIDADE, GÁS CARBÔNICO E NITRITO
-- Rode no SQL Editor do Supabase (depois do 01 a 47; o 48 é de outra branch e pode vir antes ou depois).
-- Pode rodar de novo sem estragar nada. Rode nos DOIS bancos (testes e clientes).
-- Faixas usadas no app para o tambaqui (Embrapa): dureza e alcalinidade acima de 20 mg/L de CaCO3,
-- CO2 abaixo de 10 mg/L, nitrito abaixo de 0,1 mg/L.
-- ============================================================

alter table qualidade_agua add column if not exists dureza_mgl numeric(7,2)
  check (dureza_mgl is null or dureza_mgl between 0 and 1000);
alter table qualidade_agua add column if not exists alcalinidade_mgl numeric(7,2)
  check (alcalinidade_mgl is null or alcalinidade_mgl between 0 and 1000);
alter table qualidade_agua add column if not exists co2_mgl numeric(6,2)
  check (co2_mgl is null or co2_mgl between 0 and 100);
alter table qualidade_agua add column if not exists nitrito_mgl numeric(6,3)
  check (nitrito_mgl is null or nitrito_mgl between 0 and 20);

-- uma medição pode ter só um destes (ex.: só o nitrito)
alter table qualidade_agua drop constraint if exists qualidade_agua_alguma_medida;
alter table qualidade_agua add constraint qualidade_agua_alguma_medida
  check (coalesce(oxigenio_mgl, temperatura_c, ph, amonia_mgl, amonia_total_mgl, dureza_mgl, alcalinidade_mgl, co2_mgl, nitrito_mgl) is not null);

-- placa QR: a última medição mostra também os quatro novos (igual ao sql/43, só a água mudou)
create or replace function placa_publica(p_codigo text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p placas; v_faz fazendas; v_tq tanques; v_hoje date := (now() at time zone 'America/Boa_Vista')::date;
  v_lotes jsonb; v_agua jsonb;
begin
  if p_codigo is null or p_codigo !~ '^[a-z0-9]{10}$' then return null; end if;
  select * into p from placas where codigo = p_codigo;
  if not found then return null; end if;
  select * into v_faz from fazendas where id = p.fazenda_id;
  select * into v_tq from tanques where id = p.tanque_id;
  if not p.ligada or coalesce(v_faz.bloqueada, false) or not coalesce(v_faz.placas_liberadas, false) then
    return jsonb_build_object('disponivel', false, 'fazenda', v_faz.nome);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'fase', l.tipo, 'especie', l.especie, 'data_entrada', l.data_entrada,
      'peso_inicial_g', round(l.peso_inicial_kg / nullif(l.quantidade_inicial, 0) * 1000, 1),
      -- uma pesagem por dia (a última lançada no dia), no máximo as 60 mais recentes
      'pesagens', (select coalesce(jsonb_agg(jsonb_build_object('data', x.data, 'g', x.g) order by x.data), '[]'::jsonb) from (
          select distinct on (b.data) b.data, round(b.peso_amostra_kg / nullif(b.quantidade_amostrada, 0) * 1000, 1) as g
          from biometrias b where b.lote_id = l.id and b.data <= v_hoje
          order by b.data desc, b.criado_em desc limit 60) x),
      'racao_hoje', exists (select 1 from racao_consumo r where r.lote_id = l.id and r.data = v_hoje)
    ) order by l.data_entrada desc, l.criado_em desc), '[]'::jsonb)
  into v_lotes
  from lotes l where l.tanque_id = p.tanque_id and l.ativo;

  if p.mostra_agua then
    select jsonb_build_object('data', a.data, 'hora', a.hora, 'oxigenio_mgl', a.oxigenio_mgl, 'temperatura_c', a.temperatura_c, 'ph', a.ph, 'amonia_mgl', a.amonia_mgl,
      'dureza_mgl', a.dureza_mgl, 'alcalinidade_mgl', a.alcalinidade_mgl, 'co2_mgl', a.co2_mgl, 'nitrito_mgl', a.nitrito_mgl)
    into v_agua
    from qualidade_agua a where a.tanque_id = p.tanque_id and a.data <= v_hoje
    order by a.data desc, a.hora desc nulls last, a.criado_em desc limit 1;
  end if;

  return jsonb_build_object(
    'disponivel', true, 'fazenda', v_faz.nome, 'tanque', v_tq.nome, 'hoje', v_hoje,
    'mostra', jsonb_build_object('agua', p.mostra_agua, 'crescimento', p.mostra_crescimento, 'fases', p.mostra_fases),
    'whatsapp', case when p.mostra_whatsapp then v_faz.whatsapp_visitantes end,
    'lotes', v_lotes, 'agua', v_agua);
end $$;
revoke execute on function placa_publica(text) from public;
grant execute on function placa_publica(text) to anon, authenticated;
