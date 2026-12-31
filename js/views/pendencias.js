// Lançamentos guardados no aparelho que ainda não chegaram ao servidor.
import { esc, fmtData, fmtNum, plural, pesoMedioTxt } from '../util.js';
import { confirmar } from '../dialogo.js';
import * as db from '../db.js';
import { esperarEnvio } from '../sync.js';
import { PESO_SACO_PADRAO_KG } from '../config.js';
import { aguaExtrasTxt } from '../calc.js';

export const ROTULO = { racao_consumo: 'Ração', biometrias: 'Biometria', mortalidade: 'Mortalidade', despescas: 'Despesca', manejos: 'Probiótico', qualidade_agua: 'Água' };

export function descricao(it, ref) {
  const p = it.payload;
  const lote = ref.lotes.find((l) => l.id === p.lote_id);
  const tanqueId = p.tanque_id || (lote && lote.tanque_id);
  const tanque = ref.tanques.find((t) => t.id === tanqueId);
  let valor = '';
  if (it.tabela === 'racao_consumo') { // 600 kg (24 sacos), 37,5 kg (1,5 saco): o mesmo jeito da tela de lançar
    const kg = Number(p.quantidade_kg) || 0, sc = Math.round((kg / (ref.kgSaco || PESO_SACO_PADRAO_KG)) * 10) / 10;
    valor = `${fmtNum(kg, Number.isInteger(kg) ? 0 : 2)} kg (${fmtNum(sc, Number.isInteger(sc) ? 0 : 1)} ${sc > 0 && sc <= 1 ? 'saco' : 'sacos'})`;
  }
  else if (it.tabela === 'biometrias') valor = `${fmtNum(p.peso_amostra_kg, Number.isInteger(Number(p.peso_amostra_kg)) ? 0 : 3)} kg em ${plural(p.quantidade_amostrada, 'peixe', 'peixes')} (médio ${pesoMedioTxt(p.peso_amostra_kg / p.quantidade_amostrada)})`;
  else if (it.tabela === 'qualidade_agua') valor = [p.oxigenio_mgl != null && `O₂ ${fmtNum(p.oxigenio_mgl, 1)}`, p.temperatura_c != null && `${fmtNum(p.temperatura_c, 1)} °C`, p.ph != null && `pH ${fmtNum(p.ph, 1)}`, p.amonia_total_mgl != null && `amônia ${fmtNum(p.amonia_total_mgl, 2)}`, p.amonia_mgl != null && `NH₃ ${fmtNum(p.amonia_mgl, p.amonia_mgl < 0.01 ? 3 : 2)}`, ...aguaExtrasTxt(p)].filter(Boolean).join(', ');
  else if (it.tabela === 'manejos') valor = `${p.produto}, ${fmtNum(p.dose, Number.isInteger(p.dose) ? 0 : 2)} ${p.unidade}, ${p.via === 'agua' ? 'na água' : 'na ração'}`;
  else if (it.tabela === 'despescas') valor = `${p.tipo === 'total' ? 'total' : 'parcial'}, ${plural(p.quantidade, 'peixe', 'peixes')}, ${fmtNum(p.peso_bruto_kg, 0)} kg bruto`;
  else valor = `${plural(p.quantidade, 'peixe', 'peixes')}`;
  return { titulo: `${ROTULO[it.tabela] || it.tabela} · ${tanque ? tanque.nome : 'tanque'}`, sub: `${fmtData(p.data)} · ${valor}`, valor };
}

export async function renderPendencias(ctx, el) {
  const meuId = ctx.state.perfil.id;
  const todos = await db.filaList();
  const meus = todos.filter((i) => i.registrado_por === meuId);
  const outros = todos.length - meus.length;

  el.innerHTML = `
    <h1>Pendentes de envio</h1>
    ${outros ? `<p class="aviso">Há ${plural(outros, 'lançamento', 'lançamentos')} de outro usuário neste aparelho. Eles serão enviados quando essa pessoa entrar.</p>` : ''}
    ${meus.length ? `
      <div class="acoes" style="margin:0 0 .8rem"><button class="btn primario" id="b-enviar" type="button"${navigator.onLine ? '' : ' disabled'}>Enviar agora</button></div>
      ${navigator.onLine ? '' : '<p class="aviso">Sem internet. Os lançamentos serão enviados assim que a conexão voltar.</p>'}
      <div class="card"><ul class="lista">${meus.map((it) => {
        const d = descricao(it, ctx.state.ref);
        return `<li><div class="esq"><b>${esc(d.titulo)}</b><small>${esc(d.sub)}</small>
          ${it.status === 'erro' ? `<small style="color:var(--erro)">Não enviado: ${esc(it.erro || 'erro')}</small>` : '<small>Aguardando envio</small>'}</div>
          <button class="btn mini perigo" data-descartar="${esc(it.uuid_local)}" type="button">Descartar</button></li>`;
      }).join('')}</ul></div>`
      : '<div class="card vazio"><p>Tudo enviado.<br>Nenhum lançamento pendente.</p></div>'}`;

  const enviar = el.querySelector('#b-enviar');
  if (enviar) enviar.addEventListener('click', async () => {
    enviar.disabled = true; enviar.textContent = 'Enviando…';
    let r = null;
    try { r = await ctx.sincronizarAgora(true); } catch { r = null; }
    if (r && r.semRede) ctx.toast('Sem conexão com o servidor', 'erro');
    else if (r && r.erroAparelho) ctx.toast('Não foi possível ler os lançamentos guardados no aparelho', 'erro');
    renderPendencias(ctx, el);
  });
  el.querySelectorAll('[data-descartar]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!(await confirmar({ titulo: 'Descartar este lançamento?', texto: 'Ele não será enviado e não poderá ser recuperado.', ok: 'Descartar', perigo: true }))) return;
      await esperarEnvio();   // se estava sendo enviado agora, espera terminar (senão o envio podia gravar o item de volta)
      await db.filaRemove(b.dataset.descartar);
      await ctx.atualizarPendentes();
      renderPendencias(ctx, el);
    }));
}
