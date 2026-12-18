// Erros do app no celular de cada pessoa ficam registrados para o administrador (sql/46, pedido de 17/12/2026).
// Antes, quando o app quebrava no aparelho de um cliente, ninguém ficava sabendo.
// Manda só o texto do erro, onde foi e a tela (nunca dados lançados). Até 10 por sessão, sem repetir o mesmo.
// Sem internet, ou sem o sql/46 rodado no banco, não faz nada.
const MAX_SESSAO = 10;
// barulho do navegador ou da rede, que não é defeito do app
const IGNORAR = /ResizeObserver loop|Failed to fetch|NetworkError|Load failed|AbortError|The operation was aborted|Script error\.?$/i;

let enviados = 0;
const vistos = new Set();
let versao = null;

async function lerVersao() {
  try { const ks = await caches.keys(); versao = ks.find((k) => k.startsWith('piscicultura-shell')) || null; } catch { /* sem cache */ }
}

export function iniciarRegistroErros(getClient, podeEnviar = () => true) {
  lerVersao();
  const enviar = (mensagem, onde, pilha) => {
    const msg = String(mensagem || '').trim();
    if (!msg || IGNORAR.test(msg) || enviados >= MAX_SESSAO || !navigator.onLine || !podeEnviar()) return;
    const chave = msg + '|' + (onde || '');
    if (vistos.has(chave)) return;
    vistos.add(chave); enviados++;
    const client = getClient();
    if (!client) return;
    Promise.resolve(client.rpc('registrar_erro', {
      p_mensagem: msg.slice(0, 500), p_onde: onde ? String(onde).slice(0, 200) : null, p_pilha: pilha ? String(pilha).slice(0, 2000) : null,
      p_rota: location.hash.slice(0, 120) || '#/', p_versao: versao, p_navegador: navigator.userAgent.slice(0, 200),
    })).catch(() => { /* registrar o erro nunca pode dar outro erro */ });
  };
  window.addEventListener('error', (e) => {
    if (!(e instanceof ErrorEvent) || !e.message) return; // arquivo que não carregou: é a js/carga.js que cuida
    const arq = e.filename ? e.filename.split('/').pop() : '';
    enviar(e.message, arq ? `${arq}:${e.lineno}:${e.colno}` : null, e.error && e.error.stack);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    enviar(r && r.message ? r.message : String(r), 'promessa', r && r.stack);
  });
}
