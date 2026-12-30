// Testa o sql/50: gerente vê e lança o valor da ração e as despesas gerais; funcionário não; receita continua só do dono.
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
await db.exec(readFileSync(DIR + '50_gerente_ve_custos.sql', 'utf8')); // de novo: pode repetir
const D = '00000000-0000-4000-8000-0000000000a1', G = '00000000-0000-4000-8000-0000000000a2', W = '00000000-0000-4000-8000-0000000000a3', T = '00000000-0000-4000-8000-0000000000b1';
await db.exec(`insert into auth.users values ('${D}','d@x'), ('${G}','g@x'), ('${W}','w@x');`);
const como = async (uid, sql) => { await db.exec(`set role authenticated; set teste.uid = '${uid}';`); try { return { rows: (await db.query(sql)).rows }; } catch (e) { return { erro: e.message, rows: [] }; } finally { await db.exec('reset role;'); } };
await como(D, `select criar_fazenda('Fazenda X', 'Dono', '111.444.777-35')`);
const F = (await db.query(`select fazenda_id f from usuarios where id = '${D}'`)).rows[0].f;
await db.exec(`insert into usuarios (id, fazenda_id, nome, papel) values ('${W}','${F}','Func','funcionario'), ('${G}','${F}','Ger','gerente');
  insert into tanques (id, fazenda_id, nome) values ('${T}','${F}','T1');
  insert into usuario_tanques (usuario_id, tanque_id) values ('${W}','${T}') on conflict do nothing;`);
let r = await como(G, `insert into racao_estoque (fazenda_id, data_compra, quantidade_kg, fornecedor, custo_total) values ('${F}', '2026-12-30', 1000, 'X', 3940)`);
checa(!r.erro, 'gerente lança compra de ração com o valor pago' + (r.erro ? ': ' + r.erro : ''));
r = await como(G, `select custo_total::float v from racao_estoque_visivel()`); checa(r.rows[0] && r.rows[0].v === 3940, 'gerente vê o valor pago ' + JSON.stringify(r));
r = await como(W, `select custo_total from racao_estoque_visivel()`); checa(r.rows[0] && r.rows[0].custo_total === null, 'funcionário continua sem ver o valor');
r = await como(D, `select custo_total::float v from racao_estoque_visivel()`); checa(r.rows[0] && r.rows[0].v === 3940, 'dono vê o valor');
r = await como(G, `insert into despesas_gerais (fazenda_id, data, categoria, valor) values ('${F}', '2026-12-30', 'energia', 850)`);
checa(!r.erro, 'gerente lança despesa geral' + (r.erro ? ': ' + r.erro : ''));
r = await como(G, `select count(*)::int n from despesas_gerais`); checa(r.rows[0].n === 1, 'gerente vê a despesa');
r = await como(G, `update despesas_gerais set valor = 900`); checa(!r.erro && (await db.query('select valor::float v from despesas_gerais')).rows[0].v === 900, 'gerente corrige a despesa');
r = await como(W, `select count(*)::int n from despesas_gerais`); checa(r.erro || r.rows[0].n === 0, 'funcionário não vê despesas');
r = await como(W, `insert into despesas_gerais (fazenda_id, data, categoria, valor) values ('${F}', '2026-12-30', 'energia', 1)`); checa(!!r.erro, 'funcionário não lança despesa');
if ((await db.query(`select to_regclass('public.despesca_vendas') t`)).rows[0].t) {
  r = await como(G, `select count(*)::int n from despesca_vendas`); checa(r.erro || r.rows[0].n === 0, 'receita (venda da despesca) continua fora do alcance do gerente');
}
r = await como(G, `select count(*)::int n from custos_lote`); checa(r.erro || r.rows[0].n === 0, 'custo do alevino continua só do dono');
console.log('RESULTADO:', ok ? 'TUDO OK' : 'COM FALHAS'); if (!ok) process.exit(1);
