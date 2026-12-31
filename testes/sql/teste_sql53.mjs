// Testa o sql/53: o gerente põe comprador/preço numa despesca antiga sem apagar o que o dono já tinha, e vê o comprador (não o preço).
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
await db.exec(readFileSync(DIR + '53_gerente_venda_despesca_antiga.sql', 'utf8')); // de novo: pode repetir
const L = '00000000-0000-4000-8000-0000000000c1', U1 = '00000000-0000-4000-8000-0000000000d1', U2 = '00000000-0000-4000-8000-0000000000d2';
const D = '00000000-0000-4000-8000-0000000000a1', G = '00000000-0000-4000-8000-0000000000a2', W = '00000000-0000-4000-8000-0000000000a3', T = '00000000-0000-4000-8000-0000000000b1';
await db.exec(`insert into auth.users values ('${D}','d@x'), ('${G}','g@x'), ('${W}','w@x');`);
const como = async (uid, sql) => { await db.exec(`set role authenticated; set teste.uid = '${uid}';`); try { return { rows: (await db.query(sql)).rows }; } catch (e) { return { erro: e.message, rows: [] }; } finally { await db.exec('reset role;'); } };
await como(D, `select criar_fazenda('Fazenda X', 'Dono', '111.444.777-35')`);
const F = (await db.query(`select fazenda_id f from usuarios where id = '${D}'`)).rows[0].f;
await db.exec(`insert into usuarios (id, fazenda_id, nome, papel) values ('${W}','${F}','Func','funcionario'), ('${G}','${F}','Ger','gerente');
  insert into tanques (id, fazenda_id, nome) values ('${T}','${F}','T1');
  insert into usuario_tanques (usuario_id, tanque_id) values ('${W}','${T}') on conflict do nothing;`);
await db.exec(`insert into lotes (id, tanque_id, tipo, especie, data_entrada, quantidade_inicial, peso_inicial_kg) values ('${L}','${T}','engorda','Tambaqui','2026-09-01',3000,300);
  insert into despescas (uuid_local,lote_id,data,tipo,quantidade,peso_bruto_kg,registrado_por) values ('${U1}','${L}','2026-12-30','parcial',500,1000,'${G}'), ('${U2}','${L}','2026-12-30','parcial',100,200,'${D}');`);
const venda = async (u) => (await db.query(`select preco_kg::float p, comprador c from despesca_vendas where despesca_uuid = '${u}'`)).rows[0];
// dono já pôs o preço; o gerente só coloca o comprador depois
let r = await como(D, `select registrar_venda_despesca('${U1}', 9.5, null)`); checa(!r.erro, 'dono grava o preço' + (r.erro ? ': ' + r.erro : ''));
r = await como(G, `select registrar_venda_despesca('${U1}', null, 'Frigorífico A')`); checa(!r.erro, 'gerente coloca o comprador' + (r.erro ? ': ' + r.erro : ''));
let v = await venda(U1); checa(v && v.p === 9.5 && v.c === 'Frigorífico A', 'o preço do dono continua e o comprador entrou ' + JSON.stringify(v));
r = await como(G, `select registrar_venda_despesca('${U1}', 10, null)`); v = await venda(U1); checa(!r.erro && v.p === 10 && v.c === 'Frigorífico A', 'gerente muda o preço sem apagar o comprador ' + JSON.stringify(v));
r = await como(G, `select comprador, tem_preco from despesca_compradores(array['${U1}','${U2}']::uuid[])`);
checa(!r.erro && r.rows.length === 1 && r.rows[0].comprador === 'Frigorífico A' && r.rows[0].tem_preco === true && !('preco_kg' in r.rows[0]), 'gerente vê o comprador e que já tem preço (sem o valor)' + (r.erro ? ': ' + r.erro : ''));
r = await como(G, `select count(*)::int n from despesca_vendas`); checa(r.erro || r.rows[0].n === 0, 'gerente continua sem ler a tabela de vendas');
r = await como(W, `select * from despesca_compradores(array['${U1}']::uuid[])`); checa(r.erro || r.rows.length === 0, 'funcionário não vê comprador');
// dono continua substituindo tudo (deixar vazio apaga o campo)
r = await como(D, `select registrar_venda_despesca('${U1}', 8, null)`); v = await venda(U1); checa(!r.erro && v.p === 8 && v.c === null, 'dono grava como antes (comprador vazio apaga) ' + JSON.stringify(v));
r = await como(D, `select registrar_venda_despesca('${U1}', null, null)`); checa(!r.erro && !(await venda(U1)), 'dono apaga a venda deixando tudo vazio');
r = await como(G, `select registrar_venda_despesca('${U2}', null, 'Cliente B')`); v = await venda(U2); checa(!r.erro && v && v.p === null && v.c === 'Cliente B', 'gerente coloca só o cliente numa despesca sem venda');
r = await como(G, `select registrar_venda_despesca('${U2}', null, null)`); checa(!r.erro && !!(await venda(U2)), 'gerente não apaga');
// outra fazenda
const D2 = '00000000-0000-4000-8000-0000000000a9';
await db.exec(`insert into auth.users values ('${D2}','d2@x')`);
await como(D2, `select criar_fazenda('Outra', 'Dono2', '529.982.247-25')`);
r = await como(D2, `select * from despesca_compradores(array['${U2}']::uuid[])`); checa(r.erro || r.rows.length === 0, 'dono de outra fazenda não vê o comprador desta');
r = await db.query(`select has_function_privilege('anon', 'despesca_compradores(uuid[])', 'execute') a, has_function_privilege('anon', 'registrar_venda_despesca(uuid,numeric,text)', 'execute') b`); checa(r.rows[0].a === false && r.rows[0].b === false, 'visitante sem login não usa as funções');
console.log('RESULTADO:', ok ? 'TUDO OK' : 'COM FALHAS'); if (!ok) process.exit(1);
