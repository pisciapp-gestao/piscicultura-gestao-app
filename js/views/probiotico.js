// Relatório de probiótico (30/12/2026, pedido do cliente: "consigo lançar mas não acho o relatório").
// Período (7/30/90 dias ou datas escolhidas) e tanque: total por produto, aplicações de cada tanque,
// tanques com lote ativo que ficaram sem probiótico. PDF para mandar no WhatsApp e planilha (CSV).
import { carregarGerador, carregarFontes, abrirVisualizador } from '../pdf_ui.js';
import { gerarPdfProbiotico } from '../pdf_probiotico.js';
import { esc, fmtData, fmtNum, fmtInt, hojeISO, nomeArquivo, dataArquivo, celulaCsv } from '../util.js';

const somaDias = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const nat = (a, b) => String(a).localeCompare(String(b), 'pt-BR', { numeric: true, sensitivity: 'base' });
export const viaTxt = (v) => (v === 'agua' ? 'Na água' : 'Na ração');
export const doseTxt = (dose, un) => `${String(Number(dose)).replace('.', ',')} ${un}`;

// soma as doses de um produto: g vira kg e mL vira L quando passa de 1000 (2.500 g = 2,5 kg)
export function totalDoses(lista) {
  const massa = lista.filter((m) => m.unidade === 'g' || m.unidade === 'kg').reduce((s, m) => s + Number(m.dose) * (m.unidade === 'kg' ? 1000 : 1), 0);
  const vol = lista.filter((m) => m.unidade === 'mL' || m.unidade === 'L').reduce((s, m) => s + Number(m.dose) * (m.unidade === 'L' ? 1000 : 1), 0);
  const f = (v) => fmtNum(v, Math.abs(v - Math.round(v)) < 0.0005 ? 0 : v < 10 ? 2 : 1).replace(/(,\d*?)0+$/, '$1').replace(/,$/, ''); // 2,70 → 2,7
  const partes = [];
  if (massa > 0) partes.push(massa >= 1000 ? `${f(massa / 1000)} kg` : `${f(massa)} g`);
  if (vol > 0) partes.push(vol >= 1000 ? `${f(vol / 1000)} L` : `${f(vol)} mL`);
  return partes.join(' + ') || '–';
}

// junta aplicações por produto (nome sem diferença de maiúsculas/espaços)
export function porProduto(lista) {
  const m = new Map();
  for (const a of lista) {
    const k = String(a.produto || '').trim().toLowerCase();
    if (!m.has(k)) m.set(k, { produto: String(a.produto || '').trim(), itens: [], tanques: new Set() });
    const g = m.get(k); g.itens.push(a); g.tanques.add(a.tanque);
  }
  return [...m.values()].map((g) => ({ produto: g.produto, vezes: g.itens.length, total: totalDoses(g.itens), tanques: g.tanques.size }))
    .sort((a, b) => b.vezes - a.vezes || nat(a.produto, b.produto));
}

function baixarCsv(nome, texto) {
  const blob = new Blob([texto], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export async function renderProbiotico(ctx, el) {
  el.innerHTML = '<p class="carregando">Montando relatório…</p>';
  if (!navigator.onLine) {
    el.innerHTML = '<h1>Probiótico aplicado</h1><div class="card vazio"><p>Este relatório precisa de internet.</p></div>';
    return;
  }
  const hoje = hojeISO();
  const fazenda = (ctx.state.perfil.fazendas && ctx.state.perfil.fazendas.nome) || 'Piscicultura';
  const tanques = ctx.state.ref.tanques || [];
  let desde = somaDias(hoje, -89);
  let [linhas, lotes, nomes] = await Promise.all([
    ctx.api.manejosPeriodo(desde).catch(() => null),
    ctx.api.lotes().catch(() => ctx.state.ref.lotes || []),
    ctx.api.nomesUsuarios().catch(() => ({})),
  ]);
  if (linhas == null) {
    el.innerHTML = '<h1>Probiótico aplicado</h1><div class="card vazio"><p>Não foi possível buscar os probióticos agora. Tente de novo em instantes.</p></div>';
    return;
  }
  const quem = (uid) => nomes[uid] || (uid === ctx.state.perfil.id ? ctx.state.perfil.nome || 'Você' : 'Colega');
  const nomeTanque = (tid) => (tanques.find((t) => t.id === tid) || {}).nome || 'Tanque';
  const tanqueDoLote = (lid) => (lotes.find((l) => l.id === lid) || {}).tanque_id || null;
  const ativosIds = new Set((ctx.state.ref.lotes || []).filter((l) => l.ativo !== false).map((l) => l.tanque_id));
  const preparar = (ls) => ls.map((m) => { const tid = tanqueDoLote(m.lote_id); return { ...m, produto: String(m.produto || '').trim().replace(/\s+/g, ' '), tanque_id: tid, tanque: nomeTanque(tid), quem: quem(m.registrado_por) }; });
  let apl = preparar(linhas);

  let per = '30'; let de = somaDias(hoje, -29); let ate = hoje; let tq = '';
  const intervalo = () => (per === 'datas' ? [de, ate] : [somaDias(hoje, -(Number(per) - 1)), hoje]);

  function calcular() {
    const [ini, fim] = intervalo();
    const lista = apl.filter((m) => m.data >= ini && m.data <= fim && (!tq || m.tanque_id === tq))
      .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : nat(a.tanque, b.tanque)));
    const grupos = new Map();
    for (const m of lista) { if (!grupos.has(m.tanque_id)) grupos.set(m.tanque_id, []); grupos.get(m.tanque_id).push(m); }
    const porTanque = [...grupos.entries()].map(([id, itens]) => ({ id, nome: nomeTanque(id), itens })).sort((a, b) => nat(a.nome, b.nome));
    const sem = tanques.filter((t) => ativosIds.has(t.id) && !grupos.has(t.id) && (!tq || t.id === tq)).map((t) => t.nome).sort(nat);
    const um = ini === fim;
    const periodo = um ? fmtData(fim) : `${fmtData(ini).slice(0, 5)} a ${fmtData(fim)}`;
    const nomeTq = tq ? nomeTanque(tq) : '';
    return { ini, fim, lista, porTanque, produtos: porProduto(lista), sem, periodo, nomeTq };
  }

  const opcTanques = tanques.slice().sort((a, b) => nat(a.nome, b.nome)).map((t) => `<option value="${esc(t.id)}">${esc(t.nome)}</option>`).join('');
  el.innerHTML = `
    <h1>Probiótico aplicado</h1>
    <div class="seg no-print" style="--n:4" role="tablist">${[['7', '7 dias'], ['30', '30 dias'], ['90', '90 dias'], ['datas', 'Escolher']].map(([k, t]) => `<button type="button" data-per="${k}">${t}</button>`).join('')}</div>
    <div class="periodo-datas no-print" id="datas" hidden>
      <label>De<input type="date" id="de" max="${hoje}" value="${de}"></label>
      <label>Até<input type="date" id="ate" max="${hoje}" value="${ate}"></label>
    </div>
    ${tanques.length > 1 ? `<label class="probi-tq no-print">Tanque<select id="tq"><option value="">Todos os tanques</option>${opcTanques}</select></label>` : ''}
    <div id="resumo"></div>
    <div id="corpo"></div>
    <div class="msg-acoes no-print" id="acoes"><button class="btn primario grande" id="b-pdf" type="button">Enviar relatório (PDF)</button></div>
    <p class="no-print" style="text-align:center;margin:1.2rem 0 .4rem"><button class="link" id="b-csv" type="button">Baixar planilha (CSV)</button></p>`;

  let r = null;
  function pintar() {
    el.querySelectorAll('[data-per]').forEach((b) => b.classList.toggle('on', b.dataset.per === per));
    el.querySelector('#datas').hidden = per !== 'datas';
    r = calcular();
    const n = r.lista.length;
    el.querySelector('#resumo').innerHTML = `<div class="racao-total"><small>${esc(r.periodo)}${r.nomeTq ? ` · ${esc(r.nomeTq)}` : ''}</small><b>${fmtInt(n)} ${n === 1 ? 'aplicação' : 'aplicações'}</b><span>${n ? `em ${fmtInt(r.porTanque.length)} ${r.porTanque.length === 1 ? 'tanque' : 'tanques'}` : 'nenhum probiótico lançado neste período'}</span></div>`;
    const avisoSem = r.sem.length ? `<p class="aviso">Sem probiótico no período: <b>${r.sem.map(esc).join(', ')}</b>.</p>` : '';
    el.querySelector('#corpo').innerHTML = !n ? `${avisoSem}<div class="card vazio"><p>Nenhuma aplicação de probiótico ${r.nomeTq ? `no ${esc(r.nomeTq)} ` : ''}neste período.</p><a class="btn" href="#/lancar?tipo=manejo">Lançar probiótico</a></div>` : `
      ${avisoSem}
      <h2>Total por produto</h2>
      <div class="card tabela"><table><thead><tr><th>Produto</th><th class="n">Vezes</th><th class="n">Total aplicado</th></tr></thead>
        <tbody>${r.produtos.map((p) => `<tr><td>${esc(p.produto)}${p.tanques > 1 ? ` <small class="mudo">${fmtInt(p.tanques)} tanques</small>` : ''}</td><td class="n">${fmtInt(p.vezes)}</td><td class="n"><b>${esc(p.total)}</b></td></tr>`).join('')}</tbody></table></div>
      <h2>Por tanque</h2>
      ${r.porTanque.map((t) => `<div class="card probi-tanque"><h3>${esc(t.nome)} <small class="mudo">${fmtInt(t.itens.length)} ${t.itens.length === 1 ? 'aplicação' : 'aplicações'}</small></h3>
        <ul class="lista">${t.itens.map((m) => `<li class="probi-item"><span class="esq"><b>${esc(m.produto)}</b><small>${fmtData(m.data)} · ${viaTxt(m.via)} · ${esc(m.quem)}${m.obs ? ` · ${esc(m.obs)}` : ''}</small></span><b class="valor">${esc(doseTxt(m.dose, m.unidade))}</b></li>`).join('')}</ul></div>`).join('')}`;
    el.querySelector('#acoes').hidden = !n;
    el.querySelector('#b-csv').disabled = !n;
  }

  // período antes dos 90 dias já carregados: busca de novo
  async function garantir(ini) {
    if (ini >= desde) return;
    try { linhas = await ctx.api.manejosPeriodo(ini); desde = ini; apl = preparar(linhas); } catch { ctx.toast('Não foi possível buscar essas datas agora', 'erro'); }
  }
  el.querySelectorAll('[data-per]').forEach((b) => b.addEventListener('click', () => { per = b.dataset.per; pintar(); }));
  const ajustarDatas = async () => {
    de = el.querySelector('#de').value || de; ate = el.querySelector('#ate').value || ate;
    if (ate > hoje) ate = hoje;
    if (de > ate) [de, ate] = [ate, de];
    el.querySelector('#de').value = de; el.querySelector('#ate').value = ate;
    await garantir(de); pintar();
  };
  el.querySelector('#de').addEventListener('change', ajustarDatas);
  el.querySelector('#ate').addEventListener('change', ajustarDatas);
  const sel = el.querySelector('#tq');
  if (sel) sel.addEventListener('change', () => { tq = sel.value; pintar(); });
  pintar();

  const nomeArq = (ext) => nomeArquivo(['Probiótico aplicado', fazenda, r.nomeTq, r.ini === r.fim ? dataArquivo(r.fim) : `${dataArquivo(r.ini)} a ${dataArquivo(r.fim)}`], ext);
  const bp = el.querySelector('#b-pdf');
  bp.addEventListener('click', async () => {
    const t0 = bp.textContent; bp.disabled = true; bp.textContent = 'Montando o relatório…';
    try {
      const [jsPDF, fontes] = await Promise.all([carregarGerador(), carregarFontes()]);
      const agora = new Date();
      const doc = gerarPdfProbiotico(jsPDF, { logo: ctx.state.ref.logo || null, fazenda, fontes, geradoEm: hoje, geradoHora: `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`, geradoPor: ctx.state.perfil.nome, titulo: r.nomeTq || 'Probiótico aplicado', periodo: r.periodo, individual: !!r.nomeTq, lista: r.lista, produtos: r.produtos, porTanque: r.porTanque, sem: r.sem });
      bp.disabled = false; bp.textContent = t0;
      await abrirVisualizador({ blob: doc.output('blob'), nome: nomeArq('pdf'), titulo: `Probiótico aplicado · ${r.nomeTq ? r.nomeTq + ' · ' : ''}${r.periodo}`, toast: ctx.toast });
    } catch (e) { ctx.toast(e.message || 'Não foi possível gerar o PDF', 'erro'); bp.disabled = false; bp.textContent = t0; }
  });
  el.querySelector('#b-csv').addEventListener('click', () => {
    const L = [[`Probiótico aplicado${r.nomeTq ? ' · ' + r.nomeTq : ''}`], [r.periodo], [], ['Data', 'Tanque', 'Produto', 'Dose', 'Unidade', 'Aplicação', 'Quem lançou', 'Observação']];
    [...r.lista].reverse().forEach((m) => L.push([fmtData(m.data), m.tanque, m.produto, String(Number(m.dose)).replace('.', ','), m.unidade, viaTxt(m.via), m.quem, m.obs || '']));
    L.push([], ['Total por produto'], ['Produto', 'Vezes', 'Total aplicado']);
    r.produtos.forEach((p) => L.push([p.produto, p.vezes, p.total]));
    baixarCsv(nomeArq('csv'), '\ufeff' + L.map((l) => l.map(celulaCsv).join(';')).join('\r\n'));
  });
}
