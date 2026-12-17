// Toda frase começa com letra maiúscula (pedido do Hugo, 17/12/2026): "na ração ou na água" vira "Na ração ou na água".
// Em vez de caçar texto por texto, olha o que aparece na tela (telas, avisos, janelas) e põe maiúscula na primeira letra
// de cada LINHA que começa em minúscula. O meio da frase ("Faltam <b>3</b> sacos") não muda.
// Ficam como estão: unidades (kg, g, cm, pH... e "peixes"/"sacos" sozinhos depois do número), e-mails, links, nomes de arquivo sql/ e o que tiver data-sem-maiuscula.

const UNIDADE = /^(kg|g|cm|mm|m|ha|l|ml|mg|m²|m³|pH|g\/dia|kg\/kg|kg\/ha|mg\/l|iPhone|iPad|iOS|e-mail)(?![a-zà-ÿ])/i; // \b do JS não conhece acento: "mês" passaria por "m"
// palavra sozinha depois de um número ("0 peixes", "18 sacos"): é unidade, fica minúscula
const SO_UNIDADE = /^(peixes?|sacos?|dias?|tanques?|lotes?|vezes|horas?|meses|semanas?)$/;
const MINUSCULA = /^[a-zà-ÿ]/;
const PULA_TAG = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE', 'svg', 'SVG']);

// a linha começa neste nó? (nada visível antes dele dentro do mesmo bloco)
function comecaLinha(no) {
  let atual = no;
  for (let i = 0; i < 12; i++) {
    for (let irmao = atual.previousSibling; irmao; irmao = irmao.previousSibling) {
      if (irmao.nodeType === 3) { if (irmao.data.trim()) return false; continue; }
      if (irmao.nodeType !== 1) continue;
      if (irmao.tagName === 'BR') return true;
      if (!irmao.textContent.trim()) continue; // ícone, imagem
      const d = getComputedStyle(irmao).display;
      if (d === 'none') continue;
      if (d !== 'inline' && d !== 'contents') return true; // bloco antes: a linha recomeça
      return false; // texto inline antes: meio da frase
    }
    const pai = atual.parentElement;
    if (!pai) return true;
    const d = getComputedStyle(pai).display;
    if (d !== 'inline' && d !== 'contents') return true;
    atual = pai;
  }
  return true;
}

// plural de "saco": "1 sacos" vira "1 saco"; "faltaram 1 saco" vira "faltou 1 saco" (pedido de 17/12/2026)
const UM_SACOS = /(^|[^\d.,])((?:~|≈\s?)?1) sacos(?![a-zà-ÿ])/g;
export function pluralSacos(s) {
  if (typeof s !== 'string' || !s.includes('1 sacos')) return s;
  return s.replace(UM_SACOS, '$1$2 saco').replace(/\bfaltaram 1 saco\b/g, 'faltou 1 saco').replace(/\bsobraram 1 saco\b/g, 'sobrou 1 saco');
}
// texto visível logo antes do nó (sobe até 2 níveis quando ele é o primeiro do pai)
function textoAntes(no) {
  let atual = no;
  for (let i = 0; i < 3 && atual; i++) {
    for (let ir = atual.previousSibling; ir; ir = ir.previousSibling) { const t = ir.textContent || ''; if (t.trim()) return t; }
    atual = atual.parentElement;
  }
  return '';
}

// mesma regra para texto solto (PDFs): primeira letra maiúscula, menos unidade, e-mail, link e sql/
export function maiusculaTexto(s) {
  if (typeof s !== 'string') return s;
  s = pluralSacos(s);
  const ini = s.length - s.trimStart().length;
  const resto = s.slice(ini);
  if (!MINUSCULA.test(resto) || UNIDADE.test(resto) || SO_UNIDADE.test(resto.trim())) return s;
  if (/@|:\/\/|^www\.|^sql\//i.test(resto.split(/\s/)[0])) return s;
  return s.slice(0, ini) + resto[0].toLocaleUpperCase('pt-BR') + resto.slice(1);
}

function ajustar(no) {
  const pai0 = no.parentElement;
  if (pai0 && !PULA_TAG.has(pai0.tagName) && no.data.includes('sacos')) {
    let novo = pluralSacos(no.data);
    // número em outro elemento: "<b>1</b> sacos" ou "1<small>sacos</small>"
    if (/^\s*sacos(?![a-zà-ÿ])/.test(novo) && /(^|[^\d.,])1\s*$/.test(textoAntes(no))) novo = novo.replace('sacos', 'saco');
    if (novo !== no.data) no.data = novo;
  }
  const txt = no.data;
  const ini = txt.length - txt.trimStart().length;
  const resto = txt.slice(ini);
  if (!MINUSCULA.test(resto) || UNIDADE.test(resto) || SO_UNIDADE.test(resto.trim())) return;
  const pai = no.parentElement;
  if (!pai || PULA_TAG.has(pai.tagName) || pai.closest('[data-sem-maiuscula],[contenteditable],code,pre')) return;
  const palavra = resto.split(/\s/)[0];
  if (/@|:\/\/|^www\.|^sql\//i.test(palavra)) return;
  if (!comecaLinha(no)) return;
  no.data = txt.slice(0, ini) + resto[0].toLocaleUpperCase('pt-BR') + resto.slice(1);
}

function varrer(raiz) {
  if (raiz.nodeType === 3) { ajustar(raiz); return; }
  if (raiz.nodeType !== 1 || PULA_TAG.has(raiz.tagName)) return;
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  const nos = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) if (MINUSCULA.test(n.data.trimStart()) || n.data.includes('sacos')) nos.push(n);
  nos.forEach(ajustar);
}

export function iniciarMaiuscula(raiz = document.body) {
  if (!raiz || typeof MutationObserver === 'undefined') return;
  let fila = new Set(); let agendado = false;
  const rodar = () => { agendado = false; const f = fila; fila = new Set(); f.forEach((n) => n.isConnected && varrer(n)); };
  const pedir = (n) => { fila.add(n); if (!agendado) { agendado = true; queueMicrotask(rodar); } };
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'characterData') pedir(m.target);
      else m.addedNodes.forEach(pedir);
    }
  }).observe(raiz, { childList: true, subtree: true, characterData: true });
  varrer(raiz);
}
