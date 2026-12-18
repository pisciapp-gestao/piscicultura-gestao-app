-- ============================================================
-- 41. CONVERSÃO ALIMENTAR (da fazenda e de cada tanque)
-- Rode no SQL Editor do Supabase. Pode rodar de novo sem estragar nada.
--
-- Pedido de 18/11/2026: o cliente precisa poder alterar a conversão alimentar usada na previsão
-- "Faltam X sacos até vender". A tabela de alimentação do app tem conversão 1,6; na fazenda real deu de 1,9 a 2,4.
-- Com a conversão informada, a previsão é: peixes vivos × (peso de venda − peso médio atual) × conversão.
-- Sem conversão informada, continua a conta pela tabela de alimentação (como antes).
--  * a da fazenda: só o dono muda (como o peso do saco e o peso de venda);
--  * a do tanque: dono e gerente (como o nome, a área e o peso de venda do tanque). Vazio = usa a da fazenda.
-- ============================================================
alter table fazendas add column if not exists conversao_alimentar numeric(4,2);
alter table fazendas drop constraint if exists fazendas_conversao_ok;
alter table fazendas add constraint fazendas_conversao_ok check (conversao_alimentar is null or (conversao_alimentar >= 0.5 and conversao_alimentar <= 5));
grant select (conversao_alimentar) on fazendas to authenticated;

alter table tanques add column if not exists conversao_alimentar numeric(4,2);
alter table tanques drop constraint if exists tanques_conversao_ok;
alter table tanques add constraint tanques_conversao_ok check (conversao_alimentar is null or (conversao_alimentar >= 0.5 and conversao_alimentar <= 5));

-- ------------------------------------------------------------
-- 17/12/2026: por enquanto SÓ NA FAZENDA SÃO CARLOS e só para o dono (pedido do Hugo: "deixe isso somente no dono
-- da São Carlos, nos outros cadastros deixe desativado"). A conta segue a do produtor (áudio de 17/12):
-- ração do ciclo = peixes × (peso de venda − peso de partida) × conversão; faltam = ração do ciclo − ração já dada.
-- Liberar para outra fazenda: o administrador muda fazendas.conversao_liberada (o dono não consegue).
-- ------------------------------------------------------------
alter table fazendas add column if not exists conversao_liberada boolean not null default false;
grant select (conversao_liberada) on fazendas to authenticated;
create or replace function fazendas_conversao_so_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- pelo app (usuário logado) só o administrador do sistema muda; no SQL Editor do Supabase (sem usuário) pode
  if new.conversao_liberada is distinct from old.conversao_liberada and auth.uid() is not null and not eh_admin() then
    raise exception 'Só o administrador do sistema libera a conversão alimentar';
  end if;
  return new;
end $$;
drop trigger if exists trg_fazendas_conversao_so_admin on fazendas;
create trigger trg_fazendas_conversao_so_admin before update of conversao_liberada on fazendas
  for each row execute function fazendas_conversao_so_admin();
revoke execute on function fazendas_conversao_so_admin() from public, anon, authenticated;

-- Fazenda São Carlos (dono Rai Jimenez)
update fazendas set conversao_liberada = true where id = 'c6b3a9d2-94b5-49ee-aab7-57cdca3cdee5';
