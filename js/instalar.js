// Pop-up "Coloque o PisciApp na tela do celular".
// Android e PC (Chrome/Edge): botão Instalar, 1 toque (evento beforeinstallprompt).
// Sem o evento (já recusou, ou navegador não oferece): mostra o caminho pelo menu do navegador.
// iPhone: a Apple não deixa o site se instalar sozinho; o pop-up mostra o caminho (Compartilhar › Adicionar à Tela de Início).
// Não aparece para quem já instalou; "Agora não" = volta em 3 dias. No iPhone instalar também protege a fila sem internet.
const K_DEPOIS = 'pisci.instalarDepois', K_FEITO = 'pisci.instalado';
const lsG = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsS = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem espaço: tudo bem */ } };
let pedido = null, tentativas = 0;

const ehIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const celular = () => ehIOS() || /Android|Mobi/i.test(navigator.userAgent);
export const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true || lsG(K_FEITO) === '1';
// botão do "Mais": aparece sempre que o app não está instalado (se o Chrome não der o botão, mostra o caminho pelo menu)
export const podeInstalar = () => !instalado();

const marcaInstalado = () => { lsS(K_FEITO, '1'); pedido = null; document.getElementById('b-instalar')?.closest('p')?.remove(); };
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedido = e; });
addEventListener('appinstalled', () => { marcaInstalado(); document.getElementById('pop-instalar')?.remove(); });

const SVG_COMP = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
const SVG_ADD = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="vertical-align:-4px" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
const CSS = `#pop-instalar{position:fixed;inset:0;z-index:9000;display:grid;place-items:end center;padding:16px;background:rgba(18,53,45,.55)}
#pop-instalar .cx{width:min(420px,100%);background:var(--card,#fff);color:var(--tinta,#131416);border-radius:20px;padding:20px 18px 16px;box-shadow:0 24px 60px rgba(0,0,0,.35);display:grid;gap:12px;margin-bottom:max(8px,env(safe-area-inset-bottom))}
#pop-instalar .tp{display:flex;gap:14px;align-items:center}#pop-instalar img{width:58px;height:58px;border-radius:14px;flex:none}
#pop-instalar h2{margin:0;font:700 18px/1.25 "Manrope",system-ui,sans-serif}#pop-instalar p{margin:0;color:var(--mudo-claro,#6b706c);font-size:15px}
#pop-instalar ol{margin:0;padding-left:22px;display:grid;gap:8px;font-size:15px}
#pop-instalar button{font:600 16px "Inter",system-ui,sans-serif;padding:14px;border:0;border-radius:12px;cursor:pointer;min-height:48px}
#pop-instalar button:focus-visible{outline:3px solid var(--rio,#1b6c5a);outline-offset:2px}
#pop-instalar .at{background:var(--rio,#1b6c5a);color:#fff}#pop-instalar .dp{background:var(--campo-bg,#f2f5f3);color:var(--tinta,#131416)}
@media (min-width:700px){#pop-instalar{place-items:center}}`;

function passos(ios) {
  if (ios) {
    const chromeIOS = /CriOS/i.test(navigator.userAgent);
    return `<ol><li>Toque em ${SVG_COMP} <b>Compartilhar</b> ${chromeIOS ? '(no alto, ao lado do endereço)' : '(embaixo, no meio da tela)'}.</li><li>Role e toque em ${SVG_ADD} <b>Adicionar à Tela de Início</b>.</li><li>Toque em <b>Adicionar</b>. Pronto: o ícone aparece na tela.</li></ol>
      <p>No iPhone isso também protege o que você lançar sem internet.</p>`;
  }
  if (celular()) return `<p>Faça assim pelo menu do navegador:</p><ol><li>Toque nos <b>3 pontinhos ⋮</b> no alto do navegador.</li><li>Toque em <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>).</li><li>Confirme. Pronto: o ícone aparece na tela.</li></ol>`;
  return `<p>Faça assim pelo navegador:</p><ol><li>Na barra de endereço, clique no ícone de <b>instalar</b> (à direita),</li><li>ou no menu <b>⋮</b> › <b>Instalar PisciApp</b>.</li><li>Confirme. O PisciApp abre numa janela própria.</li></ol>`;
}

export function abrirInstalar(manual = false) {
  if (document.getElementById('pop-instalar') || instalado()) return false;
  const ios = ehIOS(), pode = !!pedido && !ios;
  if (!pode && !ios && !manual) return false;    // sozinho só oferece quando dá 1 toque (ou no iPhone)
  if (!document.getElementById('pop-instalar-css')) { const s = document.createElement('style'); s.id = 'pop-instalar-css'; s.textContent = CSS; document.head.appendChild(s); }
  const onde = celular() ? 'na tela do seu celular' : 'no seu computador';
  const antes = document.activeElement;
  const d = document.createElement('div'); d.id = 'pop-instalar';
  d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'pop-instalar-t');
  // com botão do Chrome: "Instalar agora" + "Agora não". Só com passos (iPhone/menu): 1 botão "Entendi".
  d.innerHTML = `<div class="cx"><div class="tp"><img src="icons/icon-192.png" alt=""><div><h2 id="pop-instalar-t">Coloque o PisciApp ${onde}</h2><p>Abre direto pelo ícone, como um aplicativo, e funciona sem sinal.</p></div></div>
    ${pode ? `<button type="button" class="at">Instalar agora</button><button type="button" class="dp">${manual ? 'Fechar' : 'Agora não'}</button>`
      : `${passos(ios)}<button type="button" class="at">Entendi</button>`}</div>`;
  const fecha = (dias) => {
    d.remove(); removeEventListener('keydown', tecla, true);
    if (dias && !manual) lsS(K_DEPOIS, String(Date.now() + dias * 864e5));
    if (antes && antes.isConnected && antes.focus) antes.focus();
  };
  const tecla = (e) => {
    if (!d.isConnected) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fecha(3); return; }
    if (e.key === 'Tab') {   // foco fica dentro do pop-up
      const bs = [...d.querySelectorAll('button')]; const i = bs.indexOf(document.activeElement);
      e.preventDefault(); bs[(i + (e.shiftKey ? -1 : 1) + bs.length) % bs.length].focus();
    }
  };
  d.querySelector('.at').addEventListener('click', async () => {
    if (!pode) { fecha(14); return; }
    const ev = pedido; pedido = null;
    try {
      await ev.prompt(); const r = await ev.userChoice;
      if (r && r.outcome === 'accepted') { marcaInstalado(); fecha(0); } else fecha(3);
    } catch { fecha(3); }
  });
  d.querySelector('.dp')?.addEventListener('click', () => fecha(3));
  d.addEventListener('click', (e) => { if (e.target === d) fecha(3); });
  addEventListener('keydown', tecla, true);
  document.body.appendChild(d);
  d.querySelector('.at').focus();
  return true;
}

// tela ocupada = alguma janela, "salvando", PDF aberto, abertura do app ou aviso de versão visível
const OCUPA = '.dialogo:not(.sai), .ocupado, .pdf-view, .splash:not(.sai), .versao-nova, #versao-nova, dialog[open], #pop-instalar';
const ocupada = () => [...document.querySelectorAll(OCUPA)].some((el) => el.getClientRects().length > 0);

// chamado depois que o app abre (já com login): espera a tela ficar livre e oferece uma vez
export function oferecerInstalar() {
  if (instalado() || Date.now() < +(lsG(K_DEPOIS) || 0)) return;
  if (!ocupada() && (pedido || ehIOS())) { abrirInstalar(false); return; }
  if (++tentativas < 20) setTimeout(oferecerInstalar, 6000);   // até ~2 min
}
window.__oferecerInstalar = () => { tentativas = 0; oferecerInstalar(); };
