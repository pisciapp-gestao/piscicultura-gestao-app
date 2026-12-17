-- ============================================================
-- 44. TROCAR O PRÓPRIO NOME (todo mundo: dono, gerente, funcionário e administrador)
-- Rode no SQL Editor do Supabase. Pode rodar de novo sem estragar nada.
--
-- Pedido de 17/12/2026: "tocar no nome para trocar, para todo mundo". Antes só o dono conseguia
-- mudar a linha dele em usuarios (política usuarios_update do sql/02); gerente, funcionário e o
-- administrador não tinham como corrigir o próprio nome.
--  * cada um troca SÓ o próprio nome (auth.uid()); não mexe em papel, fazenda nem ativo;
--  * nome de 2 a 80 letras, sem espaços sobrando.
-- ============================================================
create or replace function mudar_meu_nome(p_nome text) returns text
language plpgsql security definer set search_path = public as $$
declare v_nome text := btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g'));
begin
  if auth.uid() is null then raise exception 'Entre no aplicativo para trocar o nome'; end if;
  if char_length(v_nome) < 2 then raise exception 'Escreva o nome com pelo menos 2 letras'; end if;
  if char_length(v_nome) > 80 then raise exception 'Nome muito comprido (máximo 80 letras)'; end if;
  update usuarios set nome = v_nome where id = auth.uid();
  if not found then raise exception 'Usuário não encontrado'; end if;
  return v_nome;
end $$;
revoke execute on function mudar_meu_nome(text) from public, anon;
grant execute on function mudar_meu_nome(text) to authenticated;
