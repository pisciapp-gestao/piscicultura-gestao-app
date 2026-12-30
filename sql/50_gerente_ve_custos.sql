-- ============================================================
-- 50. GERENTE VÊ E LANÇA OS CUSTOS (decisão de 30/12/2026)
-- Rode no SQL Editor do Supabase (depois do 01 a 47). Pode rodar de novo sem estragar nada.
-- Rode nos DOIS bancos (testes e clientes).
-- Antes (sql/23): todo valor em R$ era só do dono. Agora:
--   - valor pago nas compras de ração: dono e gerente veem e informam;
--   - despesas gerais (energia, mão de obra...): dono e gerente lançam, veem e corrigem;
--   - receita (venda da despesca, preço do peixe) e lucro: continuam só do dono (sql/28 e sql/29 não mudam);
--   - custo dos alevinos: continua só do dono (fica na tela de lucro).
-- ============================================================

create or replace function racao_estoque_visivel()
returns table(id uuid, data_compra date, quantidade_kg numeric, fornecedor text, custo_total numeric, tipo_racao text)
language sql stable security definer set search_path = public as $$
  select id, data_compra, quantidade_kg, fornecedor,
         case when current_papel() in ('dono', 'gerente') then custo_total else null end, tipo_racao
  from racao_estoque
  where fazenda_id = current_fazenda()
$$;
revoke execute on function racao_estoque_visivel() from public, anon;
grant execute on function racao_estoque_visivel() to authenticated;

do $$
begin
  if to_regclass('public.despesas_gerais') is not null then
    drop policy if exists despesas_gerais_todas on despesas_gerais;
    create policy despesas_gerais_todas on despesas_gerais for all
      using (current_papel() in ('dono', 'gerente') and fazenda_id = current_fazenda())
      with check (current_papel() in ('dono', 'gerente') and fazenda_id = current_fazenda());
  end if;
end $$;
