-- ============================================================
-- 51. GERENTE DIGITA O PREÇO DA DESPESCA (sem ver a receita)
-- Rode no SQL Editor do Supabase (depois do 28). Pode rodar de novo sem estragar nada. Rode nos DOIS bancos.
-- Pedido do cliente (30/12/2026): quem faz a despesca é o gerente, e o preço vai para as contas a receber do dono.
-- A tabela despesca_vendas continua só do dono (o gerente não LÊ preço nem receita): o gerente grava por esta
-- função, que só escreve. Vale para a despesca da própria fazenda.
-- ============================================================

create or replace function registrar_venda_despesca(p_despesca uuid, p_preco numeric, p_comprador text)
returns void language plpgsql security definer set search_path = public as $$
declare v_f uuid; v_c text := nullif(btrim(coalesce(p_comprador, '')), '');
begin
  if current_papel() is null or current_papel() not in ('dono', 'gerente') then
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
    if current_papel() = 'dono' then delete from despesca_vendas where despesca_uuid = p_despesca; end if;
    return;
  end if;
  insert into despesca_vendas (despesca_uuid, fazenda_id, preco_kg, comprador)
  values (p_despesca, v_f, p_preco, v_c)
  on conflict (despesca_uuid) do update set preco_kg = excluded.preco_kg, comprador = excluded.comprador;
end $$;

revoke execute on function registrar_venda_despesca(uuid, numeric, text) from public, anon;
grant execute on function registrar_venda_despesca(uuid, numeric, text) to authenticated;
