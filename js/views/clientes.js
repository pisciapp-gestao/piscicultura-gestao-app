// Fazendas dos clientes (pedido do Hugo, 25/11/2026): a tela do dia a dia do administrador do SISTEMA.
// Todas as fazendas numa lista com busca, os números de cada uma em tempo real (sql/42, atualiza a cada minuto)
// e "Entrar como suporte" em um toque. O painel completo (cobranças, pacotes, financeiro) continua em #/admin.
import { icone } from '../icons.js';
import { esc, fmtData, fmtBRL, fmtInt, fmtNum, plural, hojeISO } from '../util.js';
import { pedirEntrarSuporte, situacaoFazenda, pedirPrazoTeste, temPrazoDeTeste } from './admin.js';
import { pesoHoje, vivosDoLote } from '../calc.js';
import { ALERTAS } from '../config.js';

const ATUALIZA_MS = 60000;
const KG_SACO = 25;
const diasAte = (iso) => Math.round((Date.parse(String(iso).slice(0, 10)) - Date.parse(hojeISO())) / 864e5);
// estoque sem contar há mais que isso: o saldo do app pode estar longe do galpão (alerta do administrador)
const CONTAGEM_ADMIN_DIAS = 30;
const diasDesde = (iso) => -diasAte(iso);
const horaDe = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
function haQuanto(iso) {
  if (!iso) return 'nunca lançou nada';
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (min < 60) return min <= 1 ? 'lançou agora há pouco' : `último lançamento há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `último lançamento há ${plural(h, 'hora', 'horas')}`;
  return `último lançamento há ${plural(Math.round(h / 24), 'dia', 'dias')}`;
}
const kgOuT = (kg) => (kg >= 1000 ? `${fmtNum(kg / 1000, 1)} t` : `${fmtNum(kg, 0)} kg`);

// avisos de uma fazenda: [classe, texto]. Os vermelhos primeiro.
export function avisosCliente(f, a, cobranca) {
  const out = [];
  const p = f.plano || {};
  if (f.bloqueada) out.push(['erro', 'Bloqueada']);
  if (['vencido', 'carencia'].includes(p.estado)) out.push(['erro', 'Mensalidade vencida']);
  if (p.estado === 'teste_acabou') out.push(['erro', 'Teste acabou']);
  if (cobranca) out.push(['alerta', `Cobrança esperando: ${fmtBRL(cobranca.valor)}`]);
  if (p.estado === 'teste' && p.valido_ate && diasAte(p.valido_ate) >= 0 && diasAte(p.valido_ate) <= 7) out.push(['alerta', `Teste acaba em ${plural(diasAte(p.valido_ate), 'dia', 'dias')}`]);
  if (a) {
    if (a.oxigenio_mgl != null && Number(a.oxigenio_mgl) < 4 && a.oxigenio_em && diasAte(a.oxigenio_em) >= -1) out.push(['erro', `Oxigênio baixo: ${fmtNum(a.oxigenio_mgl, 1)} mg/L (${esc(a.oxigenio_tanque || '')})`]);
    const est = Number(a.estoque_kg), porDia = Number(a.racao_7d_kg) / 7;
    // ração acabou (ou acaba hoje): vermelho e no topo (pedido do Hugo, 17/12/2026)
    // estoque negativo (deu mais do que comprou) é sempre aviso; "acabou"/"acaba" só com peixe e ração sendo dada na semana:
    // fazenda nova, sem compra nem trato ainda, não é "acabou" (revisão 17/12/2026)
    const tratando = Number(a.lotes_ativos) > 0 && porDia > 0;
    // já deu ração alguma vez nos lotes de agora: estoque zerado é "acabou" mesmo que tenha parado de tratar (por falta dela)
    const jaTratou = (a.lotes || []).some((l) => Number(l.racao_kg) > 0);
    if (Number(a.lotes_ativos) > 0 && est < 0) out.push(['erro', 'Ração acabou (falta lançar a compra)']);
    else if (Number(a.lotes_ativos) > 0 && est === 0 && (porDia > 0 || jaTratou)) out.push(['erro', 'Ração acabou']);
    else if (tratando && est / porDia < 1) out.push(['erro', 'Ração acaba hoje']);
    else if (tratando && est / porDia < 7) out.push(['alerta', `Ração para ${plural(Math.max(0, Math.floor(est / porDia)), 'dia', 'dias')}`]);
    if (a.racao_conferir) out.push(['alerta', `Ração lançada a mais em ${plural(a.racao_conferir, 'lote', 'lotes')} (conferir)`]);
    const parada = Number(a.lotes_ativos) > 0 && (!a.ultima_atividade || Date.now() - Date.parse(a.ultima_atividade) > 3 * 864e5);
    if (parada && !f.bloqueada) out.push(['alerta', a.ultima_atividade ? `Parada há ${plural(Math.floor((Date.now() - Date.parse(a.ultima_atividade)) / 864e5), 'dia', 'dias')}` : 'Nunca lançou']);
    // alertas novos (17/12/2026): erros do app, pesagem atrasada, estoque sem contar, fazenda que não começou
    if (Number(a.erros_24h) > 0) out.push(['alerta', `${plural(Number(a.erros_24h), 'erro', 'erros')} no app em 24 h`]);
    if (Array.isArray(a.lotes)) {
      const semPesar = a.lotes.filter((l) => { const ref = l.ultima_biometria || l.data_entrada; return ref && diasDesde(ref) > ALERTAS.biometriaDias; }).length;
      if (semPesar) out.push(['alerta', `${plural(semPesar, 'lote', 'lotes')} sem pesar há mais de ${ALERTAS.biometriaDias} dias`]);
    }
    if (a.ultima_contagem !== undefined && Number(a.lotes_ativos) > 0) {
      if (!a.ultima_contagem) out.push(['alerta', 'Estoque nunca contado']);
      else if (diasDesde(a.ultima_contagem) > CONTAGEM_ADMIN_DIAS) out.push(['alerta', `Estoque sem contar há ${plural(diasDesde(a.ultima_contagem), 'dia', 'dias')}`]);
    }
    if (Number(a.lotes_ativos) === 0 && !f.bloqueada && ['teste', 'ativo'].includes(p.estado) && f.criado_em && diasDesde(f.criado_em) > 2) out.push(['alerta', 'Ainda sem lote cadastrado']);
    if (Number(a.mortos_7d) > 0 && Number(a.peixes_vivos) > 0 && Number(a.mortos_7d) / (Number(a.peixes_vivos) + Number(a.mortos_7d)) >= 0.02) out.push(['alerta', `${fmtInt(a.mortos_7d)} mortes na semana`]);
  }
  return out.sort((x, y) => (x[0] === 'erro' ? 0 : 1) - (y[0] === 'erro' ? 0 : 1));
}

export async function renderClientes(ctx, el, estado = { busca: '' }) {
  if (!ctx.state.admin) {
    el.innerHTML = `<h1>Fazendas dos clientes</h1><div class="card vazio"><p>Esta tela é do administrador do sistema.</p>
      <p class="mudo">Você entrou como <b>${esc(ctx.state.perfil.nome || '')}</b>${ctx.state.email ? ` (${esc(ctx.state.email)})` : ''}, que não está cadastrado como administrador. Entre com a conta de administrador ou peça para cadastrar esta conta.</p></div>`;
    return;
  }
  el.innerHTML = '<h1>Fazendas dos clientes</h1><p class="carregando">Carregando…</p>';
  if (!navigator.onLine) { el.innerHTML = '<h1>Fazendas dos clientes</h1><div class="card vazio">Precisa de internet.</div>'; return; }
  const rota = location.hash;
  let fazendas = [], cobrancas = [], acomp = null, quando = null, placasLib = null, erros = null;

  async function carregar() {
    const [fz, cb, ac, pl, sn, er] = await Promise.all([ctx.api.adminFazendas(), ctx.api.adminCobrancas().catch(() => []), ctx.api.adminAcompanhamento(), ctx.api.adminPlacasLiberadas ? ctx.api.adminPlacasLiberadas().catch(() => null) : null,
      ctx.api.adminSinais ? ctx.api.adminSinais().catch(() => null) : null, ctx.api.adminErros ? ctx.api.adminErros(7).catch(() => null) : null]);
    placasLib = pl; erros = er;
    // sinais do sql/46 junto dos números de cada fazenda
    if (ac && sn) for (const a of ac) { const x = sn.find((y) => y.fazenda_id === a.fazenda_id); if (x) { a.ultima_contagem = x.ultima_contagem; a.erros_24h = x.erros_24h; } }
    fazendas = fz; cobrancas = (cb || []).filter((c) => c.status === 'pendente'); acomp = comBiomassaHoje(ac); quando = new Date();
  }
  // biomassa de HOJE de cada fazenda: mesma conta das telas do cliente (última biometria + ração dada depois dela)
  function comBiomassaHoje(lista) {
    const hoje = hojeISO();
    for (const a of lista || []) {
      if (!Array.isArray(a.lotes)) continue;
      let kg = 0, comPeso = 0, estimados = 0, conferir = 0;
      for (const l of a.lotes) {
        const ph = pesoHoje({ ...l, ativo: true }, l, hoje, { semEntrada: true });
        if (ph.impossivel) conferir++;
        if (ph.kg == null) continue;
        kg += vivosDoLote(l, l) * ph.kg; comPeso++; if (ph.estimado) estimados++;
      }
      a.biomassa_kg = comPeso ? kg : null; a.biomassa_estimada = estimados > 0; a.racao_conferir = conferir;
    }
    return lista;
  }
  const dados = (f) => (acomp ? acomp.find((a) => a.fazenda_id === f.id) : null);
  const emSuporte = ctx.emSuporte && ctx.emSuporte();
  const aqui = emSuporte ? ctx.state.perfil.fazenda_id : null;

  function cartao(f) {
    const a = dados(f), s = situacaoFazenda(f), p = f.plano || {};
    const cob = cobrancas.find((c) => c.fazenda_id === f.id);
    const av = avisosCliente(f, a, cob);
    const tem = (ini) => av.some((x) => x[0] === 'erro' && x[1].startsWith(ini));
    const num = (rot, val, sub = '', ruim = false) => `<div class="cli-num${ruim ? ' ruim' : ''}"><span>${rot}</span><b>${val}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
    const o2 = a && a.oxigenio_mgl != null ? `${fmtNum(a.oxigenio_mgl, 1)}` : '—';
    const urgentes = av.filter((x) => x[0] === 'erro').map((x) => x[1]);
    return `<article class="card cli-card${f.id === aqui ? ' cli-aqui' : ''}${urgentes.length ? ' cli-vermelho' : ''}" data-faz="${esc(f.id)}">
      ${urgentes.length ? `<p class="cli-sinal" role="alert"><span class="pisca">${icone('perigo', 18)}</span><span>${urgentes.join(' · ')}</span></p>` : ''}
      <header class="cli-cab">
        <div class="esq"><h2>${esc(f.nome)}</h2><small>${esc(f.dono_nome || 'sem dono')}${f.dono_email ? ` · ${esc(f.dono_email)}` : ''}</small></div>
        <span class="cli-tags"><span class="tag ${s.classe}">${esc(s.rotulo)}${!f.bloqueada && p.valido_ate ? ` até ${fmtData(p.valido_ate)}` : ''}</span>${placasLib && placasLib.has(f.id) ? '<span class="tag ok">Placas QR</span>' : ''}</span>
      </header>
      ${av.some((x) => x[0] !== 'erro') ? `<div class="cli-avisos">${av.filter((x) => x[0] !== 'erro').map(([c, t]) => `<span class="cli-aviso ${c}">${t}</span>`).join('')}</div>` : ''}
      ${a ? `<div class="cli-nums">
        ${num('Peixes na água', fmtInt(a.peixes_vivos), plural(Number(a.lotes_ativos), 'lote ativo', 'lotes ativos'))}
        ${num('Biomassa hoje', a.biomassa_kg != null ? `${a.biomassa_estimada ? '≈ ' : ''}${kgOuT(Number(a.biomassa_kg))}` : '—', Number(a.lotes_sem_biometria) ? `${plural(Number(a.lotes_sem_biometria), 'lote', 'lotes')} sem biometria` : a.biomassa_estimada ? 'biometria + ração dada depois' : 'pela última biometria')}
        ${num('Ração hoje', `${fmtNum(Number(a.racao_hoje_kg) / KG_SACO, 1)} sc`, `semana: ${fmtNum(Number(a.racao_7d_kg) / 7 / KG_SACO, 1)} sc/dia`)}
        ${num('Estoque', `${fmtNum(Number(a.estoque_kg) / KG_SACO, 0)} sc`, `${fmtNum(Number(a.estoque_kg), 0)} kg`, tem('Ração acab'))}
        ${num('Mortes (7 dias)', fmtInt(a.mortos_7d))}
        ${num('Oxigênio', o2 === '—' ? '—' : `${o2} <em>mg/L</em>`, a.oxigenio_em ? `${fmtData(a.oxigenio_em)}${a.oxigenio_tanque ? ` · ${esc(a.oxigenio_tanque)}` : ''}` : 'sem medição', tem('Oxigênio'))}
      </div>` : ''}
      <p class="cli-pe mudo">${a ? haQuanto(a.ultima_atividade) : esc(`última ração: ${f.ultimo_lancamento ? fmtData(f.ultimo_lancamento) : 'nunca'}`)} · ${plural(Number(f.tanques), 'tanque', 'tanques')} · ${plural(Number(f.pessoas), 'pessoa', 'pessoas')}</p>
      <div class="cli-acoes">
        ${f.id === aqui ? '<button class="btn" type="button" data-sair>Sair do suporte</button><span class="tag ok">Você está aqui</span>'
          : `<button class="btn primario" type="button" data-suporte="${esc(f.id)}">Abrir fazenda</button>`}
        ${temPrazoDeTeste(f) ? `<button class="btn" type="button" data-prazo="${esc(f.id)}">Prazo do teste</button>` : ''}
        <a class="btn" href="#/admin?f=${encodeURIComponent(f.id)}">Ficha e cobrança</a>
      </div>
    </article>`;
  }

  function ordenar(lista) {
    const peso = (f) => { const av = avisosCliente(f, dados(f), cobrancas.find((c) => c.fazenda_id === f.id)); return av.some((x) => x[0] === 'erro') ? 0 : av.length ? 1 : 2; };
    const ativ = (f) => { const a = dados(f); return a && a.ultima_atividade ? Date.parse(a.ultima_atividade) : 0; };
    return [...lista].sort((x, y) => peso(x) - peso(y) || ativ(y) - ativ(x) || String(x.nome).localeCompare(String(y.nome), 'pt-BR'));
  }
  function lista() {
    const t = estado.busca.trim().toLowerCase();
    const l = ordenar(fazendas.filter((f) => !t || [f.nome, f.dono_nome, f.dono_email].some((x) => String(x || '').toLowerCase().includes(t))));
    return l.length ? l.map(cartao).join('') : '<div class="card vazio">Nenhuma fazenda com esse nome.</div>';
  }
  function totais() {
    if (!acomp) return '';
    const s = (k) => acomp.reduce((t, a) => t + (Number(a[k]) || 0), 0);
    const comAviso = fazendas.filter((f) => avisosCliente(f, dados(f), cobrancas.find((c) => c.fazenda_id === f.id)).length).length;
    return `<div class="kpis cli-kpis">
      <div class="kpi"><span>Fazendas</span><b>${fmtInt(fazendas.length)}</b></div>
      <div class="kpi"><span>Peixes na água</span><b>${fmtInt(s('peixes_vivos'))}</b></div>
      <div class="kpi"><span>Biomassa</span><b>${kgOuT(s('biomassa_kg'))}</b></div>
      <div class="kpi"><span>Ração hoje</span><b>${fmtNum(s('racao_hoje_kg') / KG_SACO, 0)} sc</b></div>
      <div class="kpi${comAviso ? ' alerta' : ''}"><span>Precisam de atenção</span><b>${fmtInt(comAviso)}</b></div>
    </div>`;
  }
  // "O que está dando errado": um cartão por fazenda com problema, com todos os problemas dela; as urgentes primeiro
  // (pedido do Hugo, 11/12/2026: "se tem 7 fazendas, eu quero saber o que está dando errado")
  function problemas() {
    if (!fazendas.length) return '';
    const grupos = fazendas.map((f) => ({ f, av: avisosCliente(f, dados(f), cobrancas.find((x) => x.fazenda_id === f.id)) })).filter((g) => g.av.length);
    const graves = (g) => g.av.filter((a) => a[0] === 'erro').length;
    grupos.sort((x, y) => graves(y) - graves(x) || y.av.length - x.av.length || String(x.f.nome).localeCompare(String(y.f.nome), 'pt-BR'));
    if (!grupos.length) return `<section class="cli-tudo-ok">${icone('check', 22)}<div><b>Nada dando errado agora</b><span>As ${plural(fazendas.length, 'fazenda', 'fazendas')} estão em dia.</span></div></section>`;
    const total = grupos.reduce((t, g) => t + g.av.length, 0);
    return `<section class="cli-problemas" aria-label="O que está dando errado">
      <div class="cli-sec-cab"><h2>O que está dando errado</h2><span>${plural(grupos.length, 'fazenda', 'fazendas')} · ${plural(total, 'problema', 'problemas')}</span></div>
      <div class="cli-prob-grade">${grupos.map((g) => `<article class="cli-prob${graves(g) ? ' erro' : ''}" data-faz-prob="${esc(g.f.id)}">
        <header><b>${esc(g.f.nome)}</b>${graves(g) ? '<em class="cli-urgente">Urgente</em>' : ''}</header>
        <ul>${g.av.map(([c, t]) => `<li class="${c}">${t}</li>`).join('')}</ul>
        <footer>${g.f.id === aqui ? '<span class="tag ok">Você está aqui</span>' : `<button class="btn primario mini" type="button" data-suporte="${esc(g.f.id)}">Abrir fazenda</button>`}
          <a class="link" href="#/admin?f=${encodeURIComponent(g.f.id)}">Ficha</a></footer>
      </article>`).join('')}</div>
    </section>`;
  }
  // erros do app nos últimos 7 dias (sql/46): os mais recentes primeiro
  function listaErros() {
    if (!erros || !erros.length) return '';
    const itens = erros.slice(0, 30).map((e) => `<li><span class="mudo">${fmtData(String(e.criado_em).slice(0, 10))} ${horaDe(new Date(e.criado_em))}</span>
      <b>${esc(e.fazenda || 'sem fazenda')}</b>${e.pessoa ? ` · ${esc(e.pessoa)}` : ''}${e.rota ? ` · <span class="mudo">${esc(e.rota)}</span>` : ''}
      <span class="cli-erro-msg" data-sem-maiuscula>${esc(e.mensagem)}${e.onde ? ` <span class="mudo">(${esc(e.onde)})</span>` : ''}</span></li>`).join('');
    return `<details class="card cli-erros"><summary><b>Erros no app</b> <span class="mudo">${plural(erros.length, 'erro', 'erros')} nos últimos 7 dias</span></summary>
      <ul class="cli-erros-lista">${itens}</ul>${erros.length > 30 ? '<p class="mudo">Mostrando os 30 mais recentes.</p>' : ''}</details>`;
  }
  function desenhar() {
    const foco = document.activeElement && document.activeElement.id === 'cli-busca';
    el.innerHTML = `<h1>Fazendas dos clientes</h1>
      <p class="mudo cli-atual">Atualiza sozinho a cada minuto · ${quando ? `atualizado às ${horaDe(quando)}` : ''} <button class="link" type="button" id="cli-recarregar">Atualizar agora</button></p>
      ${acomp ? '' : '<div class="aviso">Os números de cada fazenda (peixes, biomassa, ração, oxigênio) aparecem depois que o sql/42 for rodado no banco. A lista e o suporte já funcionam.</div>'}
      ${totais()}
      ${problemas()}
      ${listaErros()}
      <div class="cli-sec-cab"><h2>Todas as fazendas</h2><span>${plural(fazendas.length, 'fazenda', 'fazendas')}</span></div>
      <label class="adm-busca cli-busca">Procurar <input id="cli-busca" type="search" placeholder="Fazenda, dono ou e-mail" value="${esc(estado.busca)}" autocomplete="off"></label>
      <div id="cli-lista" class="cli-lista">${lista()}</div>`;
    const b = el.querySelector('#cli-busca');
    b.addEventListener('input', () => { estado.busca = b.value; el.querySelector('#cli-lista').innerHTML = lista(); ligar(); });
    if (foco) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); }
    el.querySelector('#cli-recarregar').addEventListener('click', () => atualizar(true));
    ligar();
  }
  function ligar() {
    el.querySelectorAll('[data-suporte]').forEach((b) => { if (b.dataset.ligado) return; b.dataset.ligado = '1'; b.addEventListener('click', async () => {
      const f = fazendas.find((x) => x.id === b.dataset.suporte);
      b.disabled = true;
      try { if (!(await pedirEntrarSuporte(ctx, f))) b.disabled = false; } catch (e) { ctx.toast(e.message, 'erro'); b.disabled = false; }
    }); });
    el.querySelectorAll('[data-prazo]').forEach((b) => { if (b.dataset.ligado) return; b.dataset.ligado = '1'; b.addEventListener('click', async () => {
      const f = fazendas.find((x) => x.id === b.dataset.prazo);
      b.disabled = true;
      try { const novo = await pedirPrazoTeste(ctx, f); if (novo) { ctx.toast(`Teste da ${f.nome} até ${fmtData(novo)}`, 'ok'); await atualizar(); } }
      catch (e) { ctx.toast(e.message, 'erro'); }
      b.disabled = false;
    }); });
    el.querySelectorAll('[data-sair]').forEach((b) => { if (b.dataset.ligado) return; b.dataset.ligado = '1'; b.addEventListener('click', () => ctx.sairSuporte()); });
  }
  let timer = null;
  async function atualizar(avisar = false) {
    if (location.hash !== rota || !el.isConnected) { clearInterval(timer); return; }
    if (!navigator.onLine) return;
    try { await carregar(); if (location.hash === rota && el.isConnected) desenhar(); if (avisar) ctx.toast('Atualizado', 'ok'); }
    catch (e) { if (avisar) ctx.toast(e.message || 'Não foi possível atualizar', 'erro'); }
  }
  await carregar();
  desenhar();
  timer = setInterval(() => atualizar(false), ATUALIZA_MS);
}
