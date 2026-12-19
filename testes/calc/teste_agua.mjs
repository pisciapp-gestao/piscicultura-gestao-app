// Qualidade da água: faixas do tambaqui (Tabela 1, "Criação de tambaqui", Embrapa 2018) e alerta na Início.
import assert from 'node:assert/strict';
import { avaliarAgua, alertasManejo, ehTambaqui, amoniaToxica } from '../../js/calc.js';

const niveis = (m) => avaliarAgua(m).map((x) => x.nivel);
assert.deepEqual(avaliarAgua({ oxigenio_mgl: 5, temperatura_c: 29, ph: 6.5, amonia_mgl: 0.1 }), []);
assert.deepEqual(avaliarAgua({ oxigenio_mgl: 4, temperatura_c: 28, ph: 5, amonia_mgl: 0.45 }), [], 'nos limites está dentro');
assert.deepEqual(avaliarAgua({ oxigenio_mgl: 8, temperatura_c: 30, ph: 7 }), []);
assert.deepEqual(niveis({ oxigenio_mgl: 3.9 }), ['critico']);
assert.deepEqual(niveis({ amonia_mgl: 0.46 }), ['critico'], 'o limite é "menor que 0,46"');
assert.deepEqual(niveis({ ph: 4.9 }), ['critico']); assert.deepEqual(niveis({ ph: 7.1 }), ['critico']);
assert.deepEqual(niveis({ temperatura_c: 17.9 }), ['critico']);
assert.deepEqual(niveis({ temperatura_c: 31 }), ['atencao']); assert.deepEqual(niveis({ temperatura_c: 25 }), ['atencao']);
assert.deepEqual(avaliarAgua({ oxigenio_mgl: 12 }), [], 'oxigênio alto não é alerta');
assert.deepEqual(avaliarAgua({ oxigenio_mgl: null, temperatura_c: '', ph: undefined }), [], 'campo vazio não vira zero');
assert.deepEqual(niveis({ oxigenio_mgl: '3.50' }), ['critico'], 'banco devolve texto');
assert.deepEqual(niveis({ oxigenio_mgl: 0 }), ['critico'], 'zero é medição válida');
assert.ok(ehTambaqui('Tambaqui') && !ehTambaqui('Tilápia') && !ehTambaqui('Tambacu'));

const base = { resumo: {}, racaoHoje: {}, mediaSemana: {}, mortes: [], hoje: '2026-11-10', cfg: { biometriaDias: 9999, racaoDesvio: 0.5, morteDiasSeguidos: 3 } };
const lotes = [{ id: 'l1', tanque_id: 't1', especie: 'Tambaqui', data_entrada: '2026-10-01' }, { id: 'l2', tanque_id: 't2', especie: 'Tilápia', data_entrada: '2026-10-01' }];
const al = (agua) => alertasManejo({ ...base, lotes, agua }).filter((a) => a.tipo === 'agua');
assert.equal(al([]).length, 0);
assert.equal(al([{ tanque_id: 't1', data: '2026-11-10', hora: '07:00', oxigenio_mgl: 3 }])[0].itens[0].tanque, 't1');
assert.equal(al([{ tanque_id: 't1', data: '2026-11-09', hora: '07:00', oxigenio_mgl: 3 }]).length, 1, 'ontem ainda alerta');
assert.equal(al([{ tanque_id: 't1', data: '2026-11-08', oxigenio_mgl: 3 }]).length, 0, 'medição velha não alerta');
assert.equal(al([{ tanque_id: 't2', data: '2026-11-10', oxigenio_mgl: 3 }]).length, 0, 'sem faixa para a espécie: sem alerta');
assert.equal(al([{ tanque_id: 't1', data: '2026-11-10', temperatura_c: 32 }]).length, 0, 'só o crítico vai para Atenção');
assert.equal(al([{ tanque_id: 't1', data: '2026-11-10', hora: '07:00', oxigenio_mgl: 3 }, { tanque_id: 't1', data: '2026-11-10', hora: '15:00', oxigenio_mgl: 6 }]).length, 0, 'vale a medição mais recente');
assert.equal(al([{ tanque_id: 't1', data: '2026-11-10', hora: '15:00', oxigenio_mgl: 6 }, { tanque_id: 't1', data: '2026-11-10', hora: '07:00', oxigenio_mgl: 3 }]).length, 0, 'a ordem da lista não importa');

// amônia total do kit -> tóxica (Emerson et al., 1975): pKa = 0,09018 + 2729,92/(T+273,15)
const perto = (a, b, tol = 0.0005) => Math.abs(a - b) <= tol;
assert.ok(perto(amoniaToxica(1, 7, 28), 0.00695), 'total 1 mg/L, pH 7, 28 °C: 0,007 mg/L tóxica');
assert.ok(perto(amoniaToxica(1, 8.5, 30), 0.2025, 0.001), 'total 1 mg/L, pH 8,5, 30 °C: 0,20 mg/L tóxica');
assert.ok(amoniaToxica(2, 8, 30) > amoniaToxica(2, 7, 30) && amoniaToxica(2, 7, 32) > amoniaToxica(2, 7, 26), 'pH e temperatura mais altos: mais tóxica');
assert.equal(amoniaToxica(1, null, 30), null, 'sem pH: não calcula');
assert.equal(amoniaToxica(1, 7, ''), null, 'sem temperatura: não calcula');
assert.equal(amoniaToxica(0, 7, 28), 0, 'total zero: tóxica zero');
assert.deepEqual(avaliarAgua({ amonia_total_mgl: 1, ph: 7, temperatura_c: 29 }), [], 'kit 1 mg/L em pH 7: tóxica baixa, sem alarme falso');
assert.deepEqual(niveis({ amonia_total_mgl: 3, ph: 8.5, temperatura_c: 29 }).filter((n) => n === 'critico').length >= 1, true, 'kit 3 mg/L em pH 8,5: tóxica alta (crítico)');
assert.ok(avaliarAgua({ amonia_total_mgl: 1 }).some((x) => x.nivel === 'atencao' && /sem pH e temperatura/.test(x.texto)), 'só a total: avisa que falta pH e temperatura');
assert.ok(avaliarAgua({ amonia_total_mgl: 1, temperatura_c: 29 }).some((x) => /sem pH:/.test(x.texto)), 'falta só o pH: diz que falta o pH');
assert.deepEqual(avaliarAgua({ amonia_mgl: 0.1, amonia_total_mgl: 50, ph: 9, temperatura_c: 32 }).filter((x) => /amônia/.test(x.texto)), [], 'medição com a tóxica já gravada: vale a gravada');

// água sem medir (cfg.aguaDias): tanque com peixe sem medição há mais de N dias
const lotes2 = [{ id: 'l1', tanque_id: 't1', especie: 'Tambaqui', data_entrada: '2026-11-01' }, { id: 'l2', tanque_id: 't2', especie: 'Tilápia', data_entrada: '2026-11-01' }];
const sem = (agua, cfg = { biometriaDias: 999, racaoDesvio: 9, morteDiasSeguidos: 99, aguaDias: 7 }) => (alertasManejo({ lotes: lotes2, resumo: {}, racaoHoje: {}, mediaSemana: {}, mortes: [], hoje: '2026-11-20', cfg, agua }).find((a) => a.tipo === 'agua_sem') || { itens: [] }).itens;
assert.deepEqual(sem([{ tanque_id: 't1', data: '2026-11-15', oxigenio_mgl: 5 }, { tanque_id: 't2', data: '2026-11-13', oxigenio_mgl: 5 }]), [], 'medido há 5 e 7 dias: sem aviso');
assert.deepEqual(sem([{ tanque_id: 't1', data: '2026-11-15', oxigenio_mgl: 5 }, { tanque_id: 't2', data: '2026-11-12', oxigenio_mgl: 5 }]), [{ tanque: 't2', dias: 8 }], 'há 8 dias: avisa (qualquer espécie)');
assert.deepEqual(sem([{ tanque_id: 't1', data: '2026-11-15', oxigenio_mgl: 5 }]), [{ tanque: 't2', dias: null }], 'tanque com peixe que nunca mediu em 14 dias: avisa');
assert.deepEqual(sem([{ tanque_id: 't2', data: '2026-11-01', ph: 7 }, { tanque_id: 't2', data: '2026-11-19', ph: 7 }, { tanque_id: 't1', data: '2026-11-19', ph: 7 }]), [], 'vale a medição mais recente');
assert.deepEqual(sem([], { biometriaDias: 999, racaoDesvio: 9, morteDiasSeguidos: 99 }), [], 'sem aguaDias (fazenda que não mede): nunca avisa');

console.log('RESULTADO: TUDO OK (água)');
