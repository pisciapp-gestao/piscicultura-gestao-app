// Trava automática de segurança para TODA tabela, inclusive as que ainda vão nascer (28/12/26).
// O teste_vazamento.mjs só aplica os sql/01–17 e tem uma lista FIXA de 17 tabelas; as tabelas criadas do sql/18 em diante
// (despescas, qualidade_agua, transferencias, povoamentos, placas, erros_app...) ficam fora dele.
// Este teste descobre as tabelas pelo catálogo do Postgres depois de rodar TODOS os sql/ e confere:
//   1) toda tabela do schema public tem RLS ligado;
//   2) nenhuma regra (policy) libera tudo ("using true") para visitante/logado, salvo uma lista curta e justificada;
//   3) visitante sem login não lê nenhuma linha de nenhuma tabela;
//   4) o dono da Fazenda Dois não lê nenhuma linha da Fazenda Um em nenhuma tabela que tenha fazenda_id/tanque_id/lote_id.
// Rodar de dentro de testes/sql (usa o PGlite de lá):  node teste_rls_todas_tabelas.mjs
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const DIR = process.env.SQL_DIR || fileURLToPath(new URL('../../sql/', import.meta.url));
let ok = true, n = 0;
const checa = (c, m) => { n++; if (!c) { console.log('FALHA ' + m); ok = false; } };
// tabelas que podem ser lidas por todos de propósito (catálogo de preços). Qualquer outra com "using true" é falha.
const LIVRES = new Set(['pacotes']);

const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('teste.uid', true), '')::uuid $$; grant usage on schema auth to anon, authenticated;`);
const arquivos = readdirSync(DIR).filter((f) => /^\d\d_.*\.sql$/.test(f) && !f.startsWith('05_')).sort();
for (const f of arquivos.filter((f) => f < '22')) await db.exec(readFileSync(DIR + f, 'utf8'));
// como no Supabase: anon/authenticated recebem tudo por padrão; só o RLS segura (mesmo preparo do teste_seguranca_sql.mjs)
await db.exec(`grant usage on schema public to anon, authenticated;
  grant select, insert, update, delete on all tables in schema public to anon, authenticated;
  alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
  alter table despescas add column if not exists preco_kg numeric; alter table despescas add column if not exists comprador text;
  create table despesas_gerais (id uuid primary key default gen_random_uuid(), fazenda_id uuid, data date, categoria text, valor numeric, descricao text, registrado_por uuid, criado_em timestamptz default now());
  alter table despesas_gerais enable row level security; grant select, insert, update, delete on despesas_gerais to authenticated;`);
for (const f of arquivos.filter((f) => f >= '22')) await db.exec(readFileSync(DIR + f, 'utf8'));
await db.exec(readFileSync(new URL('./compat_cadastro.sql', import.meta.url), 'utf8'));
console.log(`aplicados ${arquivos.length} arquivos sql/`);

const tabelas = (await db.query(`select c.relname t, c.relrowsecurity rls from pg_class c join pg_namespace s on s.oid = c.relnamespace
  where s.nspname = 'public' and c.relkind in ('r','p') order by 1`)).rows;
console.log(`${tabelas.length} tabelas no schema public`);
// 1) RLS ligado em todas
for (const { t, rls } of tabelas) checa(rls, `tabela "${t}" está SEM RLS (qualquer logado lê/escreve tudo)`);
// 2) policy que libera tudo
const abertas = (await db.query(`select tablename t, policyname p, cmd, roles::text r, coalesce(qual,'') q, coalesce(with_check,'') w from pg_policies
  where schemaname = 'public' and (qual = 'true' or with_check = 'true')`)).rows;
for (const x of abertas) {
  const soLeitura = x.cmd === 'SELECT';
  checa(LIVRES.has(x.t) && soLeitura, `policy "${x.p}" em "${x.t}" (${x.cmd}, ${x.r}) libera tudo: using=${x.q || '-'} check=${x.w || '-'}`);
}

// dados: duas fazendas com tanque, lote e lançamentos básicos
const id = (c) => `00000000-0000-4000-8000-0000000000${c}`;
const [D1, D2] = [id('a1'), id('b1')], [T1, T2] = [id('c1'), id('c2')], [L1, L2] = [id('d1'), id('d2')];
await db.exec(`insert into auth.users values ('${D1}','d1@x'), ('${D2}','d2@x');`);
const como = async (uid, sql) => {
  await db.exec(uid ? `set role authenticated; set teste.uid = '${uid}';` : `set role anon; set teste.uid = '';`);
  try { const r = await db.query(sql); return { rows: r.rows }; } catch (e) { return { erro: e.message, rows: [] }; }
  finally { await db.exec("reset role; set teste.uid = '';"); }
};
for (const [d, nome] of [[D1, 'Um'], [D2, 'Dois']]) { const r = await como(d, `select criar_fazenda('Fazenda ${nome}', 'Dono ${nome}')`); if (r.erro) console.log('aviso criar_fazenda: ' + r.erro); }
const fz = async (u) => (await db.query(`select fazenda_id f from usuarios where id = '${u}'`)).rows[0]?.f;
const [F1, F2] = [await fz(D1), await fz(D2)];
checa(!!F1 && !!F2, 'as duas fazendas de teste foram criadas');
await db.exec(`insert into tanques (id, fazenda_id, nome) values ('${T1}','${F1}','T1'), ('${T2}','${F2}','T9');
  insert into lotes (id, tanque_id, tipo, especie, data_entrada, quantidade_inicial, peso_inicial_kg) values
   ('${L1}','${T1}','engorda','Tambaqui','2026-01-01',1000,100), ('${L2}','${T2}','engorda','Tambaqui','2026-01-01',1000,100);`);
// tenta semear 1 linha da Fazenda Um em CADA tabela com fazenda_id/tanque_id/lote_id preenchendo só as colunas obrigatórias
const cols = async (t) => (await db.query(`select column_name c, data_type d, is_nullable n, column_default def, is_identity ident, is_generated gen from information_schema.columns
  where table_schema='public' and table_name=$1 order by ordinal_position`, [t])).rows;
// valor permitido por um CHECK do tipo  col in ('a','b')  ou  col = any(array['a','b'])
const checks = async (t) => (await db.query(`select pg_get_constraintdef(oid) d from pg_constraint where conrelid = $1::regclass and contype = 'c'`, ['public.' + t])).rows.map((r) => r.d);
const literalDoCheck = (defs, c) => { for (const d of defs) { if (!new RegExp('\\b' + c + '\\b').test(d)) continue; const m = d.match(/'([^']*)'::/); if (m) return `'${m[1]}'`; } return null; };
const valor = (c, d) => c === 'fazenda_id' ? `'${F1}'` : c === 'tanque_id' ? `'${T1}'` : c === 'lote_id' ? `'${L1}'` : /_por$|usuario_id/.test(c) ? `'${D1}'`
  : d === 'uuid' ? 'gen_random_uuid()' : /date/.test(d) ? `'2026-12-01'` : /timestamp/.test(d) ? 'now()' : /int|numeric|double|real/.test(d) ? '1'
  : d === 'boolean' ? 'false' : /json/.test(d) ? `'{}'` : d === 'ARRAY' ? `'{}'` : `'x'`;
const ligadas = [], semSemente = [];
for (const { t } of tabelas) {
  const cs = await cols(t); const chave = cs.find((c) => ['fazenda_id', 'tanque_id', 'lote_id'].includes(c.c));
  if (!chave) continue;
  ligadas.push([t, chave.c]);
  const defs = await checks(t);
  const usar = cs.filter((c) => c.ident !== 'YES' && c.gen !== 'ALWAYS' && ((c.n === 'NO' && c.def == null) || ['fazenda_id', 'tanque_id', 'lote_id'].includes(c.c)));
  let semeou = false;
  for (let tent = 0; tent < 3 && !semeou; tent++) {   // tenta de novo trocando 'x' por valores de check comuns
    const v = usar.map((c) => { const lit = /char|text/.test(c.d) ? literalDoCheck(defs, c.c) : null; const x = lit || valor(c.c, c.d); return x === `'x'` && tent ? [`'engorda'`, `'outro'`][tent - 1] : x; });
    try { await db.exec(`insert into ${t} (${usar.map((c) => c.c).join(',')}) values (${v.join(',')})`); semeou = true; } catch (e) { if (tent === 2) semSemente.push(`${t} (${e.message.slice(0, 60)})`); }
  }
}
// 3) visitante e 4) dono de outra fazenda
for (const { t } of tabelas) {
  if (LIVRES.has(t)) continue;
  const r = await como(null, `select count(*)::int n from ${t}`);
  checa(!!r.erro || r.rows[0].n === 0, `visitante sem login lê ${r.rows[0]?.n} linha(s) de "${t}"`);
}
for (const [t, c] of ligadas) {
  const alvo = c === 'fazenda_id' ? F1 : c === 'tanque_id' ? T1 : L1;
  const r = await como(D2, `select count(*)::int n from ${t} where ${c} = '${alvo}'`);
  checa(!!r.erro || r.rows[0].n === 0, `dono da Fazenda Dois lê ${r.rows[0]?.n} linha(s) da Fazenda Um em "${t}"`);
  const u = await como(D2, `update ${t} set ${c} = ${c} where ${c} = '${alvo}' returning 1`);
  checa(!!u.erro || u.rows.length === 0, `dono da Fazenda Dois ALTERA ${u.rows.length} linha(s) da Fazenda Um em "${t}"`);
}
console.log(`tabelas ligadas a fazenda/tanque/lote: ${ligadas.length}; sem linha de teste (checadas só por RLS/policy): ${semSemente.length}`);
if (semSemente.length) console.log('  ' + semSemente.join('\n  '));
console.log(`${n} verificações. RESULTADO:`, ok ? 'TUDO OK' : 'HÁ FALHAS');
process.exit(ok ? 0 : 1);
