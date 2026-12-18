// Conta do produtor com a conversão alimentar (exemplo real do caderno da São Carlos, Açude 5.5, 17/12/2026)
import assert from 'node:assert/strict';
import { previsaoRacao } from '../../js/calc.js';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('OK   ', m); };
const perto = (a, b, tol = 0.5) => Math.abs(a - b) <= tol;

// 16.224 peixes entraram com 1,1 kg; venda 3,5 kg; conversão 2,3; sem pesagem desde a entrada
const lote = { quantidade_inicial: 16224, peso_inicial_kg: 16224 * 1.1 };
const meio = previsaoRacao(lote, { ultimo_peso_medio_kg: null, racao_kg: 40000, mortos: 0 }, 3.5, 2.3);
ok(perto(meio.cicloKg, 16224 * 2.4 * 2.3), 'ração do ciclo = peixes × (venda − entrada) × conversão (89.556 kg)');
ok(perto(meio.dadoKg, 40000) && perto(meio.faltaKg, 16224 * 2.4 * 2.3 - 40000), 'faltam = ciclo − ração já dada');
ok(perto(meio.pmCaKg, 1.1 + 40000 / (2.3 * 16224), 0.001) && !meio.pronto, 'peso pela conversão = entrada + dada ÷ (conversão × peixes), ainda não pronto');

const real = previsaoRacao(lote, { ultimo_peso_medio_kg: null, racao_kg: 104121, mortos: 0 }, 3.5, 2.3);
ok(real.pronto && real.prontoPelaConversao && real.faltaKg === 0, 'com os 104.121 kg lançados no app o lote já está pronto pela conta do produtor');
ok(perto(real.pmCaKg, 3.89, 0.01), 'peso estimado pela conversão ≈ 3,89 kg');

// com pesagem: parte da última pesagem e só conta a ração dada depois dela
const pes = previsaoRacao(lote, { ultimo_peso_medio_kg: 2, racao_desde_bio_kg: 10000, racao_kg: 90000, mortos: 224 }, 3.5, 2.3);
ok(perto(pes.cicloKg, 16000 * 1.5 * 2.3) && perto(pes.dadoKg, 10000), 'depois da pesagem: ciclo a partir do peso pesado, descontando só a ração após a pesagem');

// sem conversão continua pela tabela
const tab = previsaoRacao(lote, { ultimo_peso_medio_kg: null, racao_kg: 0, mortos: 0 }, 3.5);
ok(tab.conversao == null && tab.tabelaKg > 0, 'sem conversão a previsão segue a tabela de alimentação');
console.log(`\n${n} OK\nRESULTADO: TUDO OK`);
