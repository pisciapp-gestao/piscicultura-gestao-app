// Testa o sql/45 (revisão de 17/12/2026): ração não vai para lote de outra fazenda, "quem lançou" não muda,
// transferência com mais peixe que o estimado só esvaziando o tanque.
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
await db.exec(readFileSync(DIR + '45_correcoes_revisao.sql', 'utf8')); // de novo: pode repetir

const R = '00000000-0000-4000-8000-0000000000e1', V = '00000000-0000-4000-8000-0000000000e2', F = '00000000-0000-4000-8000-0000000000e3', O = '00000000-0000-4000-8000-0000000000e4';
await db.exec(`insert into auth.users values ('${R}','r@x'), ('${V}','v@x'), ('${F}','f@x'), ('${O}','o@x');`);
const como = async (uid, sql) => { await db.exec(`set role authenticated; set teste.uid = '${uid}';`); try { return { rows: (await db.query(sql)).rows }; } catch (e) { return { erro: e.message, rows: [] }; } finally { await db.exec(`reset role; set teste.uid = '';`); } };
const um = (r) => r.rows[0] && Object.values(r.rows[0])[0];
const q1 = async (sql) => (await db.query(sql)).rows[0];
const g = (n) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`;
const hoje = (await q1(`select (now() at time zone 'America/Boa_Vista')::date::text d`)).d;

const FZ = um(await como(R, `select criar_fazenda('Fazenda Sol', 'Rai', '111.444.777-35')`));
const FO = um(await como(O, `select criar_fazenda('Fazenda Outra', 'Otto', '529.982.247-25')`));
await db.exec(`update fazendas set teste_ate = hoje_local() + 30`);
const conv = async (papel, uid, nome) => { const c = um(await como(R, `select criar_convite('${papel}')`)); await como(uid, `select aceitar_convite('${c}', '${nome}')`); };
await conv('gerente', V, 'Victor'); await conv('funcionario', F, 'Zé');
const tq = async (fz, nome) => (await db.query(`insert into tanques (fazenda_id, nome) values ('${fz}', '${nome}') returning id`)).rows[0].id;
const T1 = await tq(FZ, 'Tanque 1'), T2 = await tq(FZ, 'Tanque 2'), T3 = await tq(FZ, 'Tanque 3'), TO = await tq(FO, 'Tanque da Outra');
await db.query(`insert into usuario_tanques select u, t from unnest(array['${V}','${F}']::uuid[]) u, unnest(array['${T1}','${T2}','${T3}']::uuid[]) t`);
const lote = async (t, n) => (await db.query(`insert into lotes (tanque_id, tipo, especie, data_entrada, quantidade_inicial, peso_inicial_kg) values ('${t}', 'engorda', 'Tambaqui', '2026-06-01', ${n}, ${n / 10}) returning id`)).rows[0].id;
const L1 = await lote(T1, 1000), L2 = await lote(T2, 500), LO = await lote(TO, 800);
await db.query(`insert into racao_consumo (uuid_local, lote_id, tanque_id, data, quantidade_kg, registrado_por) values ('${g(1)}', '${L1}', '${T1}', '2026-12-01', 50, '${F}')`);
await db.query(`insert into biometrias (uuid_local, lote_id, data, peso_amostra_kg, quantidade_amostrada, registrado_por) values ('${g(2)}', '${L1}', '2026-12-01', 10, 20, '${F}')`);
await db.query(`insert into mortalidade (uuid_local, lote_id, data, quantidade, registrado_por) values ('${g(3)}', '${L1}', '2026-12-01', 5, '${F}')`);
const racao = async () => q1(`select lote_id, tanque_id, registrado_por, quantidade_kg from racao_consumo where uuid_local = '${g(1)}'`);

// ---------- 1) ração não vai para lote de outra fazenda ----------
for (const [uid, quem] of [[R, 'dono'], [V, 'gerente']]) {
  let r = await como(uid, `update racao_consumo set lote_id = '${LO}' where uuid_local = '${g(1)}'`);
  checa(!!r.erro && (await racao()).lote_id === L1, `o ${quem} NÃO aponta a ração para um lote de outra fazenda`);
  r = await como(uid, `update racao_consumo set lote_id = '${L2}' where uuid_local = '${g(1)}'`);
  checa(!!r.erro && (await racao()).lote_id === L1, `o ${quem} NÃO liga a ração a um lote de outro tanque (lote e tanque têm que bater)`);
}
let r = await como(V, `update racao_consumo set lote_id = '${L2}', tanque_id = '${T2}' where uuid_local = '${g(1)}'`);
checa(!r.erro && (await racao()).lote_id === L2, 'o gerente ainda corrige o tanque e o lote juntos, dentro da fazenda' + (r.erro ? ': ' + r.erro : ''));
r = await como(R, `update racao_consumo set quantidade_kg = 60 where uuid_local = '${g(1)}'`);
checa(!r.erro && Number((await racao()).quantidade_kg) === 60, 'o dono ainda corrige a quantidade' + (r.erro ? ': ' + r.erro : ''));

// ---------- 2) quem lançou não muda ----------
for (const [tab, uuid] of [['racao_consumo', g(1)], ['biometrias', g(2)], ['mortalidade', g(3)]]) {
  r = await como(R, `update ${tab} set registrado_por = '${R}' where uuid_local = '${uuid}'`);
  const q = await q1(`select registrado_por from ${tab} where uuid_local = '${uuid}'`);
  checa(!!r.erro && q.registrado_por === F, `${tab}: o dono não troca "quem lançou" (continua o Zé)`);
}
r = await como(F, `select 1`); // funcionário corrigindo o próprio lançamento de hoje não consegue se trocar por outro
await db.query(`insert into mortalidade (uuid_local, lote_id, data, quantidade, registrado_por) values ('${g(4)}', '${L1}', '${hoje}', 2, '${F}')`);
r = await como(F, `update mortalidade set registrado_por = '${V}' where uuid_local = '${g(4)}'`);
checa((await q1(`select registrado_por from mortalidade where uuid_local = '${g(4)}'`)).registrado_por === F, 'o funcionário não passa o próprio lançamento para outro nome');
r = await como(F, `update mortalidade set quantidade = 3 where uuid_local = '${g(4)}'`);
checa(!r.erro && (await q1(`select quantidade from mortalidade where uuid_local = '${g(4)}'`)).quantidade === 3, 'o funcionário ainda corrige a quantidade do próprio lançamento de hoje' + (r.erro ? ': ' + r.erro : ''));
const trg = await q1(`select count(*)::int n from pg_trigger where tgname = 'trg_quem_lancou_fixo'`);
checa(trg.n >= 6, `a trava de "quem lançou" está em ${trg.n} tabelas de lançamento`);

// apagar a conta de quem fez povoamento: o banco limpa o "quem lançou" sozinho e a trava deixa (revisão dos agentes)
const P = '00000000-0000-4000-8000-0000000000e7';
await db.exec(`insert into auth.users values ('${P}','p@x'); insert into usuarios (id, fazenda_id, nome, papel) values ('${P}', '${FZ}', 'Pedro', 'funcionario');`);
await db.query(`insert into povoamentos (lote_id, data, quantidade, peso_total_kg, registrado_por) values ('${L2}', '2026-06-01', 10, 1, '${P}')`);
let rr = null; try { await db.exec(`delete from auth.users where id = '${P}'`); } catch (e) { rr = e.message; }
checa(!rr && (await q1(`select count(*)::int n from povoamentos where registrado_por is null and lote_id = '${L2}'`)).n === 1, 'apagar a conta de quem fez povoamento funciona (o povoamento fica, sem nome)' + (rr ? ': ' + rr : ''));
r = await como(R, `update povoamentos set registrado_por = '${R}' where lote_id = '${L2}'`);
checa(!!r.erro || (await q1(`select count(*)::int n from povoamentos where registrado_por = '${R}'`)).n === 0, 'e ninguém se coloca como autor do povoamento que ficou sem nome');

// ---------- 3) transferência ----------
const dest = (arr) => `'${JSON.stringify(arr)}'::jsonb`;
const vivos = Number(um(await db.query(`select vivos_lote('${L1}') v`).then((x) => ({ rows: x.rows }))));
r = await como(R, `select registrar_transferencia('${g(10)}', '${L1}', '${hoje}', ${dest([{ tanque_id: T3, quantidade: vivos + 100, peso_medio_kg: 0.5, tipo: 'engorda' }])}, false)`);
checa(/marque que o tanque ficou vazio/.test(r.erro || '') && Number((await q1(`select count(*) n from transferencias`)).n) === 0, `mais peixe (${vivos + 100}) do que o estimado (${vivos}) sem esvaziar: recusa e explica`);
r = await como(R, `select registrar_transferencia('${g(11)}', '${L1}', '${hoje}', ${dest([{ tanque_id: T3, quantidade: 300, peso_medio_kg: 0.5, tipo: 'engorda' }])}, false)`);
checa(!r.erro && um(r) === 1, 'parte dos peixes, sem esvaziar: salva normal' + (r.erro ? ': ' + r.erro : ''));
r = await como(R, `select registrar_transferencia('${g(13)}', '${L1}', '${hoje}', ${dest([{ tanque_id: T3, quantidade: 10, peso_medio_kg: 0.5 }])}, null)`);
checa(!r.erro && um(r) === 1, '"esvaziou" sem resposta (nulo) vale como não esvaziou, sem erro feio' + (r.erro ? ': ' + r.erro : ''));
const vivos2 = Number((await q1(`select vivos_lote('${L1}') v`)).v);
r = await como(R, `select registrar_transferencia('${g(12)}', '${L1}', '${hoje}', ${dest([{ tanque_id: T3, quantidade: vivos2 + 50, peso_medio_kg: 0.5 }])}, true)`);
checa(!r.erro && um(r) === 1 && (await q1(`select ativo from lotes where id = '${L1}'`)).ativo === false, 'contagem maior que o estimado ESVAZIANDO o tanque: salva (a contagem na hora vale)' + (r.erro ? ': ' + r.erro : ''));

console.log(ok ? '\nRESULTADO: TUDO OK' : '\nRESULTADO: COM FALHAS'); process.exit(ok ? 0 : 1);
