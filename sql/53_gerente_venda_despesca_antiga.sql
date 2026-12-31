-- 53: o gerente põe comprador e preço numa despesca ANTIGA (pedido do Victor, 30/12/26).
--   * registrar_venda_despesca: campo que o gerente deixa vazio MANTÉM o que já estava (ele não vê o preço,
--     então mandar só o comprador não pode apagar o preço que o dono pôs). O dono continua como antes.
--   * despesca_compradores: o gerente vê o comprador e SE já tem preço (nunca o valor).
-- Rodar no banco "Piscicultura Clientes". Pode rodar mais de uma vez.
begin;

create or replace function registrar_venda_despesca(p_despesca uuid, p_preco numeric, p_comprador text)
returns void language plpgsql security definer set search_path = public as $$
declare v_f uuid; v_c text := nullif(btrim(coalesce(p_comprador, '')), ''); v_p text := current_papel();
begin
  if v_p is null or v_p not in ('dono', 'gerente') then
    raise exception 'Só o dono e o gerente informam o preço da despesca';
  end if;
  if p_preco is not null and not (p_preco > 0 and p_preco <= 1000) then
    raise exception 'Preço de venda por kg inválido (até R$ 1.000)';
  end if;
  if v_c is not null and char_length(v_c) > 80 then raise exception 'Nome do comprador muito longo'; end if;
  select t.fazenda_id into v_f from despescas d join lotes l on l.id = d.lote_id join tanques t on t.id = l.tanque_id
   where d.uuid_local = p_despesca;
  if v_f is null or v_f is distinct from current_fazenda() then raise exception 'Despesca não encontrada'; end if;
  if p_preco is null and v_c is null then
    -- apagar a venda é só do dono (o gerente só lança)
    if v_p = 'dono' then delete from despesca_vendas where despesca_uuid = p_despesca; end if;
    return;
  end if;
  insert into despesca_vendas (despesca_uuid, fazenda_id, preco_kg, comprador)
  values (p_despesca, v_f, p_preco, v_c)
  on conflict (despesca_uuid) do update set
    preco_kg  = case when v_p = 'gerente' then coalesce(excluded.preco_kg, despesca_vendas.preco_kg) else excluded.preco_kg end,
    comprador = case when v_p = 'gerente' then coalesce(excluded.comprador, despesca_vendas.comprador) else excluded.comprador end;
end $$;
revoke all on function registrar_venda_despesca(uuid, numeric, text) from public, anon;
grant execute on function registrar_venda_despesca(uuid, numeric, text) to authenticated;

create or replace function despesca_compradores(p_despescas uuid[])
returns table (despesca_uuid uuid, comprador text, tem_preco boolean)
language sql stable security definer set search_path = public as $$
  select v.despesca_uuid, v.comprador, v.preco_kg is not null
  from despesca_vendas v
  where v.despesca_uuid = any (coalesce(p_despescas, '{}'::uuid[]))
    and v.fazenda_id = current_fazenda()
    and current_papel() in ('dono', 'gerente')
$$;
revoke all on function despesca_compradores(uuid[]) from public, anon;
grant execute on function despesca_compradores(uuid[]) to authenticated;

commit;
