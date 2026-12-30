-- 52: o gerente ganha 4 funções (pedido do Hugo, 30/12/26):
--   1) Equipe: só os FUNCIONÁRIOS (convidar, liberar tanques, desativar, desconectar aparelhos). Não promove ninguém.
--   2) Placas com QR code: dos tanques dele.
--   3) Ajustes técnicos: peso do saco, peso de venda e conversão alimentar (preço do peixe, logo e plano continuam do dono).
--   4) Histórico: só ver (sem restaurar) e sem custo de alevino nem venda da despesca.
-- Rodar no banco "Piscicultura Clientes". Pode rodar mais de uma vez.
begin;

-- 1) Equipe
drop policy if exists ut_select on usuario_tanques;
create policy ut_select on usuario_tanques for select using (
  usuario_id = auth.uid()
  or (current_papel() in ('dono', 'gerente') and exists (select 1 from tanques t where t.id = usuario_tanques.tanque_id and t.fazenda_id = current_fazenda())));

drop policy if exists convites_select on convites;
create policy convites_select on convites for select using (
  fazenda_id = current_fazenda() and (current_papel() = 'dono' or (current_papel() = 'gerente' and papel = 'funcionario')));

-- o gerente salva o funcionário por aqui (acesso ativo + tanques). Só mexe nos tanques que ele mesmo tem.
create or replace function public.equipe_salvar_funcionario(p_usuario uuid, p_ativo boolean, p_tanques uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare v_f uuid := current_fazenda(); v_p text := current_papel(); u usuarios;
begin
  if v_f is null or coalesce(v_p, '') not in ('dono', 'gerente') then raise exception 'Apenas o dono ou o gerente cuidam da equipe'; end if;
  select * into u from usuarios where id = p_usuario and fazenda_id = v_f;
  if u.id is null then raise exception 'Pessoa não encontrada'; end if;
  if u.id = auth.uid() then raise exception 'Você não pode mudar o seu próprio acesso'; end if;
  if v_p = 'gerente' and u.papel <> 'funcionario' then raise exception 'O gerente só cuida dos funcionários'; end if;
  if p_ativo is not null then update usuarios set ativo = p_ativo where id = u.id; end if;
  delete from usuario_tanques ut where ut.usuario_id = u.id and tem_acesso_tanque(ut.tanque_id)
    and not (ut.tanque_id = any (coalesce(p_tanques, '{}'::uuid[])));
  insert into usuario_tanques (usuario_id, tanque_id)
    select u.id, t from unnest(coalesce(p_tanques, '{}'::uuid[])) t where tem_acesso_tanque(t)
    on conflict do nothing;
end $$;
revoke all on function public.equipe_salvar_funcionario(uuid, boolean, uuid[]) from public, anon;
grant execute on function public.equipe_salvar_funcionario(uuid, boolean, uuid[]) to authenticated;

-- funções que hoje só aceitam o dono (mesmo texto de antes, só muda a trava)
CREATE OR REPLACE FUNCTION public.aparelhos_conectados()
 RETURNS TABLE(usuario_id uuid, aparelhos bigint, ultimo_uso timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  select u.id, count(s.id), max(coalesce(s.refreshed_at::timestamptz, s.created_at))
  from usuarios u left join auth.sessions s on s.user_id = u.id
  where u.fazenda_id = current_fazenda()
    and (current_papel() = 'dono' or (current_papel() = 'gerente' and (u.papel = 'funcionario' or u.id = auth.uid())))
  group by u.id
$function$;

CREATE OR REPLACE FUNCTION public.cancelar_convite(p_token text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if coalesce(current_papel(), '') not in ('dono', 'gerente') then raise exception 'Apenas o dono ou o gerente cancelam convites'; end if;
  update convites set cancelado = true where token = p_token and fazenda_id = current_fazenda() and usado_em is null
    and (current_papel() = 'dono' or papel = 'funcionario');
end $function$;

CREATE OR REPLACE FUNCTION public.criar_convite(p_papel text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_token text;
begin
  if coalesce(current_papel(), '') not in ('dono', 'gerente') then raise exception 'Apenas o dono ou o gerente convidam pessoas'; end if;
  if current_papel() = 'gerente' and p_papel is distinct from 'funcionario' then raise exception 'O gerente só convida funcionários'; end if;
  if p_papel not in ('gerente', 'funcionario') then raise exception 'Papel inválido'; end if;
  if (select count(*) from convites where fazenda_id = current_fazenda() and usado_em is null and not cancelado and expira_em > now()) >= 20 then
    raise exception 'Há muitos convites em aberto. Cancele os que não vai usar.';
  end if;
  insert into convites (fazenda_id, papel, criado_por) values (current_fazenda(), p_papel, auth.uid())
    returning token into v_token;
  return v_token;
end $function$;

CREATE OR REPLACE FUNCTION public.desconectar_aparelhos(p_usuario uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare v_f uuid; n int;
begin
  select fazenda_id into v_f from usuarios where id = p_usuario;
  if v_f is null then raise exception 'Pessoa não encontrada'; end if;
  if not (eh_admin() or (current_papel() = 'dono' and v_f = current_fazenda())
          or (current_papel() = 'gerente' and v_f = current_fazenda() and p_usuario <> auth.uid()
              and exists (select 1 from usuarios where id = p_usuario and papel = 'funcionario'))) then
    raise exception 'Apenas o dono (ou o gerente, para funcionários) desconecta aparelhos';
  end if;
  delete from auth.sessions where user_id = p_usuario;
  get diagnostics n = row_count;
  insert into admin_acoes (quem, acao, fazenda_id, detalhe)
  values (auth.uid(), 'desconectou aparelhos', v_f, jsonb_build_object('usuario', p_usuario, 'aparelhos', n));
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.placa_salvar(p_tanque uuid, p_ligada boolean, p_agua boolean, p_crescimento boolean, p_fases boolean, p_whatsapp boolean)
 RETURNS placas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_f uuid := current_fazenda(); r placas;
begin
  if v_f is null or coalesce(current_papel(), '') not in ('dono', 'gerente') then raise exception 'Apenas o dono ou o gerente cuidam das placas com QR code'; end if;
  if not placas_da_fazenda_liberadas(v_f) then raise exception 'Placas com QR code são um serviço à parte. Fale com o suporte do PisciApp para contratar.'; end if;
  if not exists (select 1 from tanques where id = p_tanque and fazenda_id = v_f) or not tem_acesso_tanque(p_tanque) then raise exception 'Tanque não encontrado'; end if;
  insert into placas (tanque_id, fazenda_id, codigo, ligada, mostra_agua, mostra_crescimento, mostra_fases, mostra_whatsapp)
  values (p_tanque, v_f, placa_novo_codigo(), coalesce(p_ligada, false), coalesce(p_agua, true), coalesce(p_crescimento, true), coalesce(p_fases, true), coalesce(p_whatsapp, false))
  on conflict (tanque_id) do update set
    ligada = coalesce(p_ligada, placas.ligada), mostra_agua = coalesce(p_agua, placas.mostra_agua),
    mostra_crescimento = coalesce(p_crescimento, placas.mostra_crescimento), mostra_fases = coalesce(p_fases, placas.mostra_fases),
    mostra_whatsapp = coalesce(p_whatsapp, placas.mostra_whatsapp), atualizado_em = now()
  returning * into r;
  return r;
end $function$;

CREATE OR REPLACE FUNCTION public.placa_salvar_whatsapp(p_numero text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_f uuid := current_fazenda(); v_n text := nullif(regexp_replace(coalesce(p_numero, ''), '[^0-9]', '', 'g'), '');
begin
  if v_f is null or coalesce(current_papel(), '') not in ('dono', 'gerente') then raise exception 'Apenas o dono ou o gerente cuidam das placas com QR code'; end if;
  if not placas_da_fazenda_liberadas(v_f) then raise exception 'Placas com QR code são um serviço à parte. Fale com o suporte do PisciApp para contratar.'; end if;
  if v_n is not null and v_n !~ '^[0-9]{10,13}$' then raise exception 'WhatsApp inválido: use o DDD e o número, por exemplo (95) 99999-0000'; end if;
  update fazendas set whatsapp_visitantes = v_n where id = v_f;
  return v_n;
end $function$;

CREATE OR REPLACE FUNCTION public.placa_trocar_codigo(p_tanque uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_f uuid := current_fazenda(); v_c text;
begin
  if v_f is null or coalesce(current_papel(), '') not in ('dono', 'gerente') then raise exception 'Apenas o dono ou o gerente cuidam das placas com QR code'; end if;
  if not placas_da_fazenda_liberadas(v_f) then raise exception 'Placas com QR code são um serviço à parte. Fale com o suporte do PisciApp para contratar.'; end if;
  update placas set codigo = placa_novo_codigo(), atualizado_em = now() where tanque_id = p_tanque and fazenda_id = v_f and tem_acesso_tanque(p_tanque) returning codigo into v_c;
  if v_c is null then raise exception 'Este tanque ainda não tem placa'; end if;
  return v_c;
end $function$;

-- 2) Placas: o gerente lê as placas dos tanques dele
drop policy if exists placas_select on placas;
create policy placas_select on placas for select using (
  fazenda_id = current_fazenda() and (current_papel() = 'dono' or (current_papel() = 'gerente' and tem_acesso_tanque(tanque_id))));

-- 3) Ajustes técnicos da fazenda (dono e gerente)
create or replace function public.salvar_ajuste_tecnico(p_campo text, p_valor numeric)
returns void language plpgsql security definer set search_path = public as $$
declare v_f uuid := current_fazenda();
begin
  if v_f is null or coalesce(current_papel(), '') not in ('dono', 'gerente') then raise exception 'Apenas o dono ou o gerente mudam os ajustes'; end if;
  if p_campo = 'kg_saco' then
    if p_valor is null or p_valor < 1 or p_valor > 100 then raise exception 'Peso do saco inválido'; end if;
    update fazendas set kg_saco = p_valor where id = v_f;
  elsif p_campo = 'peso_venda_kg' then
    if p_valor is not null and (p_valor <= 0 or p_valor > 100) then raise exception 'Peso de venda inválido'; end if;
    update fazendas set peso_venda_kg = p_valor where id = v_f;
  elsif p_campo = 'conversao_alimentar' then
    if p_valor is not null and (p_valor <= 0 or p_valor > 10) then raise exception 'Conversão inválida'; end if;
    update fazendas set conversao_alimentar = p_valor where id = v_f;
  else
    raise exception 'Ajuste desconhecido';
  end if;
end $$;
revoke all on function public.salvar_ajuste_tecnico(text, numeric) from public, anon;
grant execute on function public.salvar_ajuste_tecnico(text, numeric) to authenticated;

-- 4) Histórico: o gerente só vê, e sem os valores que são só do dono
drop policy if exists historico_select on historico;
create policy historico_select on historico for select using (
  fazenda_id = current_fazenda()
  and (current_papel() = 'dono'
       or (current_papel() = 'gerente' and tabela not in ('custos_lote', 'despesca_vendas', 'fazendas'))));

commit;
