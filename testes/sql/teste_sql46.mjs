// Testa o sql/46: erros do app (cada um só grava, pela função, com limite) e os sinais do administrador.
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
await db.exec(readFileSync(DIR + '46_erros_e_alertas_admin.sql', 'utf8')); // de novo: pode repetir

const R = '00000000-0000-4000-8000-0000000000d1', V = '00000000-0000-4000-8000-0000000000d2', F = '00000000-0000-4000-8000-0000000000d3', ADM = '00000000-0000-4000-8000-0000000000d9', OUT = '00000000-0000-4000-8000-0000000000d5';
await db.exec(`insert into auth.users values ('${R}','r@x'), ('${V}','v@x'), ('${F}','f@x'), ('${ADM}','a@x'), ('${OUT}','o@x');`);
const como = async (uid, sql) => { await db.exec(uid ? `set role authenticated; set teste.uid = '${uid}';` : `set role anon; set teste.uid = '';`); try { return { rows: (await db.query(sql)).rows }; } catch (e) { return { erro: e.message, rows: [] }; } finally { await db.exec(`reset role; set teste.uid = '';`); } };
const um = (r) => r.rows[0] && Object.values(r.rows[0])[0];
const nome = async (id) => (await db.query(`select nome from usuarios where id = '${id}'`)).rows[0]?.nome;
const papel = async (id) => (await db.query(`select papel from usuarios where id = '${id}'`)).rows[0]?.papel;

const FZ = um(await como(R, `select criar_fazenda('Fazenda Sol', 'Rai Dono', '111.444.777-35')`));
const conv = async (p, uid, n) => { const c = um(await como(R, `select criar_convite('${p}')`)); await como(uid, `select aceitar_convite('${c}', '${n}')`); };
await conv('funcionario', F, 'Zé Funcionário');
const FZ2 = um(await como(ADM, `select criar_fazenda('Fazenda do Sistema', 'Gomes', '529.982.247-25')`));
await db.exec(`insert into administradores (usuario_id) values ('${ADM}');`);
const conta = async () => Number((await db.query(`select count(*) n from erros_app`)).rows[0].n);
checa(!!FZ && !!FZ2, 'montou dono, funcionário e administrador');

let r = await como(F, `select registrar_erro('TypeError: x is undefined', 'lancar.js:10', 'pilha', '#/lancar', 'v150', 'Chrome Android')`);
checa(!r.erro && (await conta()) === 1, 'o funcionário registra um erro' + (r.erro ? ': ' + r.erro : ''));
const e1 = (await db.query(`select * from erros_app`)).rows[0];
checa(e1.fazenda_id === FZ && e1.usuario_id === F && e1.rota === '#/lancar', 'o erro fica com a fazenda e a pessoa certas (o app não escolhe)');
r = await como(F, `select * from erros_app`);
checa(!!r.erro || !r.rows.length, 'o funcionário não lê os erros');
r = await como(R, `select * from erros_app`);
checa(!!r.erro || !r.rows.length, 'nem o dono lê a tabela direto');
r = await como(F, `insert into erros_app (mensagem) values ('falso')`);
checa(!!r.erro && (await conta()) === 1, 'ninguém grava direto na tabela');
r = await como(F, `update erros_app set mensagem = 'mudei'`);
checa((await db.query(`select mensagem from erros_app`)).rows[0].mensagem.startsWith('TypeError'), 'ninguém altera um erro gravado');
r = await como(null, `select registrar_erro('anon')`);
checa(!!r.erro && (await conta()) === 1, 'quem não entrou (anon) não registra');
await como(F, `select registrar_erro('   ')`);
checa((await conta()) === 1, 'mensagem vazia é ignorada');
await como(F, `select registrar_erro('${'x'.repeat(900)}', null, '${'p'.repeat(5000)}')`);
const longo = (await db.query(`select length(mensagem) m, length(pilha) p from erros_app order by id desc limit 1`)).rows[0];
checa(longo.m === 500 && longo.p === 2000, 'mensagem e pilha muito grandes são cortadas (500 e 2.000)');
for (let i = 0; i < 40; i++) await como(F, `select registrar_erro('loop ${i}')`);
const doF = Number((await db.query(`select count(*) n from erros_app where usuario_id = '${F}'`)).rows[0].n);
checa(doF === 30, `erro em loop: para em 30 por hora (${doF})`);
await como(R, `select registrar_erro('do dono')`);
checa(Number((await db.query(`select count(*) n from erros_app where usuario_id = '${R}'`)).rows[0].n) === 1, 'o limite é por pessoa: o dono ainda registra');

r = await como(ADM, `select * from admin_erros(7)`);
checa(!r.erro && r.rows.length === 31 && r.rows.some((x) => x.fazenda === 'Fazenda Sol' && x.pessoa === 'Zé Funcionário'), 'o administrador vê os erros com fazenda e pessoa' + (r.erro ? ': ' + r.erro : ''));
r = await como(R, `select * from admin_erros(7)`);
checa(/administradores/i.test(r.erro || ''), 'o dono não vê a lista do administrador');
await db.exec(`insert into erros_app (fazenda_id, mensagem, criado_em) values ('${FZ}', 'velho', now() - interval '2 days')`);
r = await como(ADM, `select * from admin_sinais()`);
const s1 = r.rows.find((x) => x.fazenda_id === FZ);
checa(!r.erro && Number(s1.erros_24h) === 31 && s1.ultima_contagem === null, 'sinais: 31 erros nas últimas 24 h (o de 2 dias atrás fica fora), sem contagem');
await db.exec(`insert into racao_contagens (fazenda_id, data, contado_kg, saldo_sistema_kg, diferenca_kg) values ('${FZ}', '2026-12-01', 100, 100, 0), ('${FZ}', '2026-12-10', 90, 100, -10)`);
r = await como(ADM, `select * from admin_sinais()`);
const s2 = r.rows.find((x) => x.fazenda_id === FZ);
checa(s2 && String(s2.ultima_contagem instanceof Date ? s2.ultima_contagem.toISOString() : s2.ultima_contagem).startsWith('2026-12-10'), 'sinais: data da última contagem do estoque');
r = await como(F, `select * from admin_sinais()`);
checa(/administradores/i.test(r.erro || ''), 'o funcionário não vê os sinais');
await db.exec(`insert into erros_app (fazenda_id, mensagem, criado_em) values ('${FZ}', 'muito velho', now() - interval '100 days')`);
await db.exec(`select setseed(0.5)`);
let apagou = false;
for (let i = 0; i < 400 && !apagou; i++) { await db.exec(`delete from erros_app where usuario_id = '${V}'`); await como(ADM, `select registrar_erro('limpeza ${i}')`); await db.exec(`delete from erros_app where usuario_id = '${ADM}'`); apagou = !(await db.query(`select 1 from erros_app where mensagem = 'muito velho'`)).rows.length; }
checa(apagou, 'erros com mais de 90 dias são apagados sozinhos');

console.log(ok ? '\nRESULTADO: TUDO OK' : '\nRESULTADO: COM FALHAS'); process.exit(ok ? 0 : 1);
