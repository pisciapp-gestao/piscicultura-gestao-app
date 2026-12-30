// Testa o sql/52: o gerente cuida dos funcionários, das placas dos tanques dele, dos ajustes técnicos e vê o histórico (sem restaurar e sem valores do dono).
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const DIR = process.env.SQL_DIR || fileURLToPath(new URL('../../sql/', import.meta.url));
let ok = true; const checa = (c, m) => { console.log((c ? 'OK    ' : 'FALHA ') + m); ok = ok && c; };
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('teste.uid', true), '')::uuid $$; grant usage on schema auth to anon, authenticated;`);
await db.exec(`grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;`);
for (const f of readdirSync(DIR).filter((f) => /^\d\d_.*\.sql$/.test(f) && !f.startsWith('05_')).sort()) await db.exec(readFileSync(DIR + f, 'utf8'));
await db.exec(readFileSync(DIR + '52_gerente_quatro_funcoes.sql', 'utf8')); // de novo: pode repetir
const D = '00000000-0000-4000-8000-0000000000a1', G = '00000000-0000-4000-8000-0000000000a2', W = '00000000-0000-4000-8000-0000000000a3', G2 = '00000000-0000-4000-8000-0000000000a4';
const T1 = '00000000-0000-4000-8000-0000000000b1', T2 = '00000000-0000-4000-8000-0000000000b2', L = '00000000-0000-4000-8000-0000000000c1';
await db.exec(`insert into auth.users values ('${D}','d@x'), ('${G}','g@x'), ('${W}','w@x'), ('${G2}','g2@x');`);
const como = async (uid, sql) => { await db.exec(`set role authenticated; set teste.uid = '${uid}';`); try { return { rows: (await db.query(sql)).rows }; } catch (e) { return { erro: e.message, rows: [] }; } finally { await db.exec('reset role;'); } };
await como(D, `select criar_fazenda('Fazenda X', 'Dono', '111.444.777-35')`);
const F = (await db.query(`select fazenda_id f from usuarios where id = '${D}'`)).rows[0].f;
await db.exec(`insert into usuarios (id, fazenda_id, nome, papel) values ('${W}','${F}','Func','funcionario'), ('${G}','${F}','Ger','gerente'), ('${G2}','${F}','Ger2','gerente');
  insert into tanques (id, fazenda_id, nome) values ('${T1}','${F}','T1'), ('${T2}','${F}','T2');
  insert into usuario_tanques (usuario_id, tanque_id) values ('${G}','${T1}'), ('${W}','${T2}') on conflict do nothing;
  alter table fazendas disable trigger user; update fazendas set placas_liberadas = true where id = '${F}'; alter table fazendas enable trigger user;`);
const q1 = async (sql) => (await db.query(sql)).rows[0];
const tanquesDe = async (u) => (await db.query(`select tanque_id t from usuario_tanques where usuario_id = '${u}' order by 1`)).rows.map((x) => x.t);
// 1) Equipe
let r = await como(G, `select criar_convite('funcionario') t`); checa(!r.erro && r.rows[0].t, 'gerente convida funcionário' + (r.erro ? ': ' + r.erro : ''));
r = await como(G, `select criar_convite('gerente')`); checa(!!r.erro, 'gerente NÃO convida gerente');
r = await como(D, `select criar_convite('gerente') t`); const tg = r.rows[0] && r.rows[0].t; checa(!!tg, 'dono continua convidando gerente');
r = await como(G, `select papel from convites`); checa(r.rows.length === 1 && r.rows[0].papel === 'funcionario', 'gerente só vê convites de funcionário');
await como(G, `select cancelar_convite('${tg}')`); checa((await q1(`select cancelado from convites where token = '${tg}'`)).cancelado === false, 'gerente não cancela convite de gerente');
r = await como(G, `select equipe_salvar_funcionario('${W}', false, array['${T1}','${T2}']::uuid[])`); checa(!r.erro, 'gerente salva o funcionário' + (r.erro ? ': ' + r.erro : ''));
checa((await q1(`select ativo from usuarios where id = '${W}'`)).ativo === false, 'gerente desativa o funcionário');
checa(JSON.stringify(await tanquesDe(W)) === JSON.stringify([T1, T2].sort()), 'libera o tanque dele (T1) e não mexe no T2 que ele não tem ' + JSON.stringify(await tanquesDe(W)));
r = await como(G, `select equipe_salvar_funcionario('${W}', true, '{}'::uuid[])`); checa(!r.erro && JSON.stringify(await tanquesDe(W)) === JSON.stringify([T2]), 'tirar o T1 não tira o T2 (que é do dono decidir)');
r = await como(G, `select equipe_salvar_funcionario('${G2}', false, null)`); checa(!!r.erro && (await q1(`select ativo from usuarios where id = '${G2}'`)).ativo === true, 'gerente NÃO mexe em outro gerente');
r = await como(G, `select equipe_salvar_funcionario('${D}', false, null)`); checa(!!r.erro, 'gerente NÃO mexe no dono');
r = await como(G, `select equipe_salvar_funcionario('${G}', true, array['${T2}']::uuid[])`); checa(!!r.erro, 'gerente não muda o próprio acesso');
await como(G, `update usuarios set papel = 'dono' where id = '${W}'`); checa((await q1(`select papel from usuarios where id = '${W}'`)).papel === 'funcionario', 'gerente não promove ninguém pela tabela');
r = await como(W, `select equipe_salvar_funcionario('${W}', true, null)`); checa(!!r.erro, 'funcionário não usa a função');
r = await como(G, `select usuario_id from aparelhos_conectados() order by 1`); checa(JSON.stringify(r.rows.map((x) => x.usuario_id)) === JSON.stringify([G, W].sort()), 'aparelhos: gerente vê só ele e os funcionários');
r = await como(G, `select desconectar_aparelhos('${W}')`); checa(!r.erro, 'gerente desconecta aparelhos do funcionário' + (r.erro ? ': ' + r.erro : ''));
r = await como(G, `select desconectar_aparelhos('${D}')`); checa(!!r.erro, 'gerente NÃO desconecta o dono');
await como(G, `select equipe_salvar_funcionario('${W}', true, array['${T1}']::uuid[])`);
r = await como(G, `select tanque_id from usuario_tanques where usuario_id = '${W}'`); checa(r.rows.length === 1 && r.rows[0].tanque_id === T1, 'gerente vê os tanques liberados do funcionário (só os tanques dele)');
// 2) Placas
r = await como(G, `select (placa_salvar('${T1}', true, true, true, true, false)).ligada l`); checa(!r.erro && r.rows[0].l === true, 'gerente liga a placa do tanque dele' + (r.erro ? ': ' + r.erro : ''));
r = await como(G, `select placa_salvar('${T2}', true, null, null, null, null)`); checa(!!r.erro, 'gerente NÃO mexe na placa de tanque que não é dele');
await como(D, `select placa_salvar('${T2}', true, null, null, null, null)`);
r = await como(G, `select tanque_id from placas`); checa(r.rows.length === 1 && r.rows[0].tanque_id === T1, 'gerente lê só a placa do tanque dele');
r = await como(D, `select count(*)::int n from placas`); checa(r.rows[0].n === 2, 'dono vê todas as placas');
r = await como(G, `select placa_trocar_codigo('${T1}')`); checa(!r.erro, 'gerente troca o código da placa dele');
r = await como(G, `select placa_trocar_codigo('${T2}')`); checa(!!r.erro, 'gerente não troca código de placa alheia');
r = await como(G, `select placa_salvar_whatsapp('(95) 99999-0000')`); checa(!r.erro, 'gerente salva o WhatsApp dos visitantes');
r = await como(W, `select placa_salvar('${T2}', false, null, null, null, null)`); checa(!!r.erro, 'funcionário não mexe nas placas');
// 3) Ajustes técnicos
r = await como(G, `select salvar_ajuste_tecnico('kg_saco', 30)`); checa(!r.erro && Number((await q1(`select kg_saco from fazendas where id = '${F}'`)).kg_saco) === 30, 'gerente muda o peso do saco' + (r.erro ? ': ' + r.erro : ''));
r = await como(G, `select salvar_ajuste_tecnico('peso_venda_kg', 3.5)`); checa(!r.erro && Number((await q1(`select peso_venda_kg from fazendas where id = '${F}'`)).peso_venda_kg) === 3.5, 'gerente muda o peso de venda');
r = await como(G, `select salvar_ajuste_tecnico('conversao_alimentar', 1.8)`); checa(!r.erro && Number((await q1(`select conversao_alimentar from fazendas where id = '${F}'`)).conversao_alimentar) === 1.8, 'gerente muda a conversão');
r = await como(G, `select salvar_ajuste_tecnico('kg_saco', 0)`); checa(!!r.erro, 'peso do saco 0 é recusado');
r = await como(G, `select salvar_ajuste_tecnico('preco_kg', 12)`); checa(!!r.erro, 'gerente NÃO muda o preço do peixe pela função');
await como(G, `update fazendas set preco_kg = 99, logo = 'x' where id = '${F}'`); const fz = await q1(`select preco_kg, logo from fazendas where id = '${F}'`); checa(Number(fz.preco_kg) !== 99 && fz.logo !== 'x', 'gerente NÃO muda preço nem logo pela tabela');
r = await como(W, `select salvar_ajuste_tecnico('kg_saco', 25)`); checa(!!r.erro, 'funcionário não muda ajustes');
r = await como(D, `select salvar_ajuste_tecnico('kg_saco', 40)`); checa(!r.erro, 'dono continua mudando');
// 4) Histórico
await db.exec(`insert into lotes (id, tanque_id, tipo, especie, data_entrada, quantidade_inicial, peso_inicial_kg) values ('${L}','${T1}','engorda','Tambaqui','2026-09-01',3000,300);`);
await como(D, `insert into custos_lote (lote_id, custo_alevino) values ('${L}', 5000)`); await como(D, `update custos_lote set custo_alevino = 5100 where lote_id = '${L}'`);
await como(D, `update lotes set quantidade_inicial = 2900 where id = '${L}'`);
const hd = await como(D, `select tabela from historico`); const hg = await como(G, `select tabela from historico`);
checa(hd.rows.some((x) => x.tabela === 'lotes') && hg.rows.some((x) => x.tabela === 'lotes'), 'gerente vê o histórico dos lotes ' + JSON.stringify([...new Set(hg.rows.map((x) => x.tabela))]));
checa(!hg.rows.some((x) => ['custos_lote', 'despesca_vendas', 'fazendas'].includes(x.tabela)), 'gerente NÃO vê custo do alevino, venda nem dados da fazenda no histórico' + (hd.rows.some((x) => x.tabela === 'custos_lote') ? '' : ' (custos_lote não entra no histórico)'));
r = await como(W, `select count(*)::int n from historico`); checa(r.erro || r.rows[0].n === 0, 'funcionário não vê o histórico');
r = await como(G, `select restaurar_exclusao(1)`); checa(!!r.erro, 'gerente NÃO restaura');
for (const f of ['equipe_salvar_funcionario(uuid,boolean,uuid[])', 'salvar_ajuste_tecnico(text,numeric)']) { r = await db.query(`select has_function_privilege('anon', '${f}', 'execute') a`); checa(r.rows[0].a === false, 'visitante sem login não usa ' + f.split('(')[0]); }
console.log('RESULTADO:', ok ? 'TUDO OK' : 'COM FALHAS'); if (!ok) process.exit(1);
