// Testa o sql/48 (cópia de segurança completa) num Postgres de verdade (PGlite):
// rações, povoamentos extras e transferências voltam; o lote não fica com peixes contados em dobro.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const DIR = process.env.SQL_DIR || fileURLToPath(new URL('../../sql/', import.meta.url));
let ok = true; const checa = (c, m) => { console.log((c ? 'OK    ' : 'FALHA ') + m); ok = ok && c; };
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('teste.uid', true), '')::uuid $$; grant usage on schema auth to anon, authenticated;`);
for (const f of readdirSync(DIR).filter((f) => /^\d\d_.*\.sql$/.test(f) && !f.startsWith('05_')).sort()) await db.exec(readFileSync(DIR + f, 'utf8'));
await db.exec(readFileSync(new URL('./compat_cadastro.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(DIR + '48_copia_completa.sql', 'utf8')); // de novo: pode repetir
await db.exec(`grant usage on schema public to anon, authenticated; grant select, insert, update, delete on all tables in schema public to anon, authenticated;`);
const D = '00000000-0000-4000-8000-0000000000a1', O = '00000000-0000-4000-8000-0000000000a4';
const T = '00000000-0000-4000-8000-0000000000b1', T2 = '00000000-0000-4000-8000-0000000000b2';
const L = '00000000-0000-4000-8000-0000000000c1', L2 = '00000000-0000-4000-8000-0000000000c2';
const R = '00000000-0000-4000-8000-0000000000d1', RO = '00000000-0000-4000-8000-0000000000d9';
await db.exec(`insert into auth.users values ('${D}','d@x'), ('${O}','o@x');`);
const como = async (uid, sql) => { await db.exec(`set role authenticated; set teste.uid = '${uid}';`); try { const r = await db.query(sql); return { rows: r.rows }; } catch (e) { return { erro: e.message, rows: [] }; } finally { await db.exec('reset role;'); } };
await como(D, `select criar_fazenda('Fazenda X', 'Dono')`); await como(O, `select criar_fazenda('Outra', 'Outro')`);
const F = (await db.query(`select fazenda_id f from usuarios where id='${D}'`)).rows[0].f;
const F2 = (await db.query(`select fazenda_id f from usuarios where id='${O}'`)).rows[0].f;
await db.exec(`insert into tanques (id,fazenda_id,nome) values ('${T}','${F}','T1'), ('${T2}','${F}','T2');
  insert into racoes (id,fazenda_id,nome) values ('${R}','${F}','Ração 32%');
  insert into lotes (id,tanque_id,tipo,especie,data_entrada,quantidade_inicial,peso_inicial_kg) values
    ('${L}','${T}','engorda','Tambaqui','2026-01-01',1000,10), ('${L2}','${T2}','engorda','Tambaqui','2026-01-01',500,5);
  insert into povoamentos (lote_id,data,quantidade,peso_total_kg,registrado_por) values ('${L}','2026-01-10',300,6,'${D}');
  insert into transferencias (grupo,fazenda_id,data,lote_origem,lote_destino,quantidade,peso_medio_kg,racao_kg,registrado_por)
    values (gen_random_uuid(),'${F}','2026-02-01','${L}','${L2}',200,0.1,15,'${D}');
  insert into racao_consumo (uuid_local,lote_id,tanque_id,data,quantidade_kg,registrado_por,racao_id)
    values (gen_random_uuid(),'${L}','${T}','2026-02-02',40,'${D}','${R}');`);
const lote = async (id) => (await db.query(`select quantidade_inicial::int q, peso_inicial_kg::float p, vivos_lote(id) v from lotes where id='${id}'`)).rows[0];
const antes = await lote(L), antes2 = await lote(L2);
checa(antes.q === 1300 && antes.v === 1100, `preparo: lote com 1.000 + 300 do povoamento extra, 200 transferidos (${JSON.stringify(antes)})`);
const tab = async (t) => (await db.query(`select to_jsonb(x) j from ${t} x`)).rows.map((r) => r.j);
const copia = { fazendas: [{ id: F }] };
for (const t of ['tanques', 'racoes', 'lotes', 'povoamentos', 'transferencias', 'racao_consumo']) copia[t] = await tab(t);
const importar = (c) => como(D, `select importar_copia('${JSON.stringify({ tabelas: c }).replace(/'/g, "''")}'::jsonb) x`);

// 1) tudo apagado: lotes, rações (e em cascata povoamentos, transferências, tratos)
await db.exec(`delete from racao_consumo; delete from lotes; delete from racoes;`);
let r = await importar(copia);
const x = r.rows[0]?.x || {};
checa(!r.erro, `importa sem erro com as rações apagadas ${r.erro || ''}`);
checa(x.racoes === 1 && x.povoamentos === 1 && x.transferencias === 1 && x.lotes === 2 && x.racao_consumo === 1, `devolve rações, lotes, povoamento, transferência e trato (${JSON.stringify(x)})`);
let depois = await lote(L);
checa(depois.q === 1300 && Math.abs(depois.p - 16) < 1e-9, `lote volta com 1.300 peixes e 16 kg, sem contar o povoamento em dobro (${JSON.stringify(depois)})`);
checa(depois.v === antes.v && (await lote(L2)).v === antes2.v, 'peixes vivos iguais aos de antes nos dois lotes');
checa((await db.query(`select racao_id from racao_consumo`)).rows[0]?.racao_id === R, 'trato volta apontando para a ração');

// 2) de novo: nada duplica
r = await importar(copia);
checa(!r.erro && Object.values(r.rows[0]?.x || {}).every((n) => n === 0), `importar de novo não duplica nada ${r.erro || JSON.stringify(r.rows[0]?.x)}`);
checa((await lote(L)).q === 1300, 'lote continua com 1.300');

// 3) só o povoamento foi apagado (o lote já descontou): ao voltar, o lote soma de novo
await db.exec(`delete from povoamentos;`);
checa((await lote(L)).q === 1000, 'apagar o povoamento desconta do lote (1.000)');
r = await importar(copia);
checa(r.rows[0]?.x?.povoamentos === 1 && (await lote(L)).q === 1300, `povoamento volta e o lote soma de novo (1.300) ${r.erro || ''}`);

// 4) linha de outra fazenda dentro da cópia é ignorada
await db.exec(`insert into tanques (id,fazenda_id,nome) values ('00000000-0000-4000-8000-0000000000b9','${F2}','TO')`);
r = await importar({ ...copia, racoes: [...copia.racoes, { id: RO, fazenda_id: F2, nome: 'Intrusa', fase: 'engorda', cor: 0, ativa: true }] });
checa(!r.erro && (await db.query(`select count(*)::int n from racoes where id='${RO}'`)).rows[0].n === 0, 'ração de outra fazenda dentro da cópia não entra');

// 5) só o dono importa
await db.exec(`insert into auth.users values ('00000000-0000-4000-8000-0000000000a2','g@x'); insert into usuarios (id,fazenda_id,nome,papel) values ('00000000-0000-4000-8000-0000000000a2','${F}','Ger','gerente');`);
r = await como('00000000-0000-4000-8000-0000000000a2', `select importar_copia('{"tabelas":{}}'::jsonb)`);
checa(!!r.erro, 'gerente NÃO importa');
console.log(ok ? 'RESULTADO: TUDO OK' : 'RESULTADO: FALHOU'); process.exit(ok ? 0 : 1);
