// Testa o sql/44: cada pessoa troca só o próprio nome (dono, gerente, funcionário e administrador).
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
await db.exec(readFileSync(DIR + '44_mudar_meu_nome.sql', 'utf8')); // de novo: pode repetir

const R = '00000000-0000-4000-8000-0000000000d1', V = '00000000-0000-4000-8000-0000000000d2', F = '00000000-0000-4000-8000-0000000000d3', ADM = '00000000-0000-4000-8000-0000000000d9', OUT = '00000000-0000-4000-8000-0000000000d5';
await db.exec(`insert into auth.users values ('${R}','r@x'), ('${V}','v@x'), ('${F}','f@x'), ('${ADM}','a@x'), ('${OUT}','o@x');`);
const como = async (uid, sql) => { await db.exec(uid ? `set role authenticated; set teste.uid = '${uid}';` : `set role anon; set teste.uid = '';`); try { return { rows: (await db.query(sql)).rows }; } catch (e) { return { erro: e.message, rows: [] }; } finally { await db.exec(`reset role; set teste.uid = '';`); } };
const um = (r) => r.rows[0] && Object.values(r.rows[0])[0];
const nome = async (id) => (await db.query(`select nome from usuarios where id = '${id}'`)).rows[0]?.nome;
const papel = async (id) => (await db.query(`select papel from usuarios where id = '${id}'`)).rows[0]?.papel;

const FZ = um(await como(R, `select criar_fazenda('Fazenda Sol', 'Rai Dono', '111.444.777-35')`));
const conv = async (p, uid, n) => { const c = um(await como(R, `select criar_convite('${p}')`)); await como(uid, `select aceitar_convite('${c}', '${n}')`); };
await conv('gerente', V, 'Victor Gerente'); await conv('funcionario', F, 'Zé Funcionário');
const FZ2 = um(await como(ADM, `select criar_fazenda('Fazenda do Sistema', 'Gomes', '529.982.247-25')`));
await db.exec(`insert into administradores (usuario_id) values ('${ADM}');`);
checa(!!FZ && !!FZ2 && (await nome(F)) === 'Zé Funcionário', 'montou dono, gerente, funcionário e administrador');

// antes do sql/44 o funcionário não conseguia (a política só deixa o dono)
let r = await como(F, `update usuarios set nome = 'Zé' where id = '${F}' returning id`);
checa(!r.rows.length && (await nome(F)) === 'Zé Funcionário', 'direto na tabela o funcionário não troca o nome (por isso a função)');

for (const [uid, novo, quem] of [[R, 'Rai', 'dono'], [V, 'Victor', 'gerente'], [F, 'José da Silva', 'funcionário'], [ADM, 'Hugo Gomes', 'administrador']]) {
  r = await como(uid, `select mudar_meu_nome('${novo}')`);
  checa(!r.erro && um(r) === novo && (await nome(uid)) === novo, `o ${quem} troca o próprio nome` + (r.erro ? ': ' + r.erro : ''));
}
r = await como(F, `select mudar_meu_nome('   Zé    do   Tanque  ')`);
checa(um(r) === 'Zé do Tanque' && (await nome(F)) === 'Zé do Tanque', 'tira os espaços sobrando');
r = await como(F, `select mudar_meu_nome(' a ')`);
checa(/2 letras/.test(r.erro || '') && (await nome(F)) === 'Zé do Tanque', 'recusa nome curto demais');
r = await como(F, `select mudar_meu_nome(null)`);
checa(/2 letras/.test(r.erro || ''), 'recusa nome vazio');
r = await como(F, `select mudar_meu_nome('${'x'.repeat(81)}')`);
checa(/80/.test(r.erro || ''), 'recusa nome com mais de 80 letras');
r = await como(F, `select mudar_meu_nome('Dono Agora')`);
checa((await papel(F)) === 'funcionario' && (await nome(R)) === 'Rai', 'só muda o nome de quem chamou: não mexe no papel nem nos outros');
r = await como(null, `select mudar_meu_nome('Hacker')`);
checa(!!r.erro, 'quem não entrou (anon) não chama a função');
r = await como(OUT, `select mudar_meu_nome('Sem Fazenda')`);
checa(/não encontrado/.test(r.erro || ''), 'conta sem cadastro de usuário recebe aviso claro');
r = await como(F, `select mudar_meu_nome($$O'Brien <b>$$)`);
checa(um(r) === "O'Brien <b>", 'aspas e símbolos são guardados como texto (a tela escapa)');

console.log(ok ? '\nRESULTADO: TUDO OK' : '\nRESULTADO: COM FALHAS'); process.exit(ok ? 0 : 1);
