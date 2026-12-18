-- ============================================================
-- 46. ERROS DO APP E ALERTAS NOVOS DO ADMINISTRADOR
-- Rode no SQL Editor do Supabase. Pode rodar de novo sem estragar nada.
--
-- Pedido de 17/12/2026 (análise do que melhorar):
--  * quando o app dá erro no celular de alguém, fica registrado aqui (antes ninguém ficava sabendo);
--    cada pessoa só GRAVA pela função registrar_erro (no máximo 30 por hora); ninguém lê, só o administrador;
--  * o administrador vê, por fazenda: erros nas últimas 24 h e a data da última contagem do estoque.
--  * erros com mais de 90 dias são apagados sozinhos.
-- ============================================================
create table if not exists erros_app (
  id bigserial primary key,
  criado_em timestamptz not null default now(),
  usuario_id uuid references auth.users(id) on delete set null,
  fazenda_id uuid references fazendas(id) on delete cascade,
  mensagem text not null,
  onde text,
  pilha text,
  rota text,
  versao text,
  navegador text
);
create index if not exists erros_app_fazenda_quando on erros_app (fazenda_id, criado_em desc);
create index if not exists erros_app_quando on erros_app (criado_em desc);
alter table erros_app enable row level security;
-- sem nenhuma política: ninguém lê nem grava direto; só pelas funções abaixo
revoke all on erros_app from public, anon, authenticated;
revoke all on sequence erros_app_id_seq from public, anon, authenticated;

create or replace function registrar_erro(p_mensagem text, p_onde text default null, p_pilha text default null,
  p_rota text default null, p_versao text default null, p_navegador text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_faz uuid;
begin
  if auth.uid() is null or coalesce(btrim(p_mensagem), '') = '' then return; end if;
  -- limite: 30 por pessoa por hora (um erro em loop não enche a tabela)
  if (select count(*) from erros_app where usuario_id = auth.uid() and criado_em > now() - interval '1 hour') >= 30 then return; end if;
  select fazenda_id into v_faz from usuarios where id = auth.uid();
  insert into erros_app (usuario_id, fazenda_id, mensagem, onde, pilha, rota, versao, navegador)
  values (auth.uid(), v_faz, left(p_mensagem, 500), left(p_onde, 200), left(p_pilha, 2000), left(p_rota, 120), left(p_versao, 40), left(p_navegador, 200));
  -- limpeza de vez em quando
  if random() < 0.02 then delete from erros_app where criado_em < now() - interval '90 days'; end if;
end $$;
revoke execute on function registrar_erro(text, text, text, text, text, text) from public, anon;
grant execute on function registrar_erro(text, text, text, text, text, text) to authenticated;

-- últimos erros (administrador)
drop function if exists admin_erros(int);
create function admin_erros(p_dias int default 7) returns table (
  id bigint, criado_em timestamptz, fazenda_id uuid, fazenda text, pessoa text, mensagem text, onde text, rota text, versao text, navegador text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Apenas administradores'; end if;
  return query
  select e.id, e.criado_em, e.fazenda_id, f.nome, u.nome, e.mensagem, e.onde, e.rota, e.versao, e.navegador
  from erros_app e left join fazendas f on f.id = e.fazenda_id left join usuarios u on u.id = e.usuario_id
  where e.criado_em > now() - make_interval(days => greatest(1, least(coalesce(p_dias, 7), 90)))
  order by e.criado_em desc limit 200;
end $$;
revoke execute on function admin_erros(int) from public, anon;
grant execute on function admin_erros(int) to authenticated;

-- sinais por fazenda que o sql/42 não traz (administrador)
drop function if exists admin_sinais();
create function admin_sinais() returns table (fazenda_id uuid, ultima_contagem date, erros_24h bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Apenas administradores'; end if;
  return query
  select f.id,
    (select max(c.data) from racao_contagens c where c.fazenda_id = f.id),
    (select count(*) from erros_app e where e.fazenda_id = f.id and e.criado_em > now() - interval '24 hours')
  from fazendas f;
end $$;
revoke execute on function admin_sinais() from public, anon;
grant execute on function admin_sinais() to authenticated;
