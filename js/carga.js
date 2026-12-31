// Se o app não abrir (sinal fraco no açude: um arquivo do app não chegou), em vez de ficar parado em
// "Carregando…" para sempre, mostra "Tentar de novo". Script comum (não módulo), carregado antes de tudo,
// para funcionar mesmo quando os módulos do app falham. Não apaga nada do que foi lançado sem sinal
// (a fila fica no IndexedDB); "Baixar o app de novo" só limpa os arquivos guardados do app.
(function () {
  var ESPERA_MS = 20000;
  var CHAVE = 'pisci-tentativas';
  var mostrado = false;
  var inicial = null;

  function mostrar(motivo) {
    if (mostrado) return;
    var root = document.getElementById('root');
    if (!root) return;
    // o app já desenhou alguma tela: não atrapalha (vale também para scripts baixados depois, como o do PDF sem sinal)
    if (motivo !== 'app' && (!inicial || !inicial.isConnected)) return;
    mostrado = true;
    var n = Number(sessionStorage.getItem(CHAVE) || 0);
    root.innerHTML =
      '<div class="carga-falhou" role="alert">' +
      '<h1>O app não abriu</h1>' +
      '<p>A internet pode estar fraca ou caiu no meio. O que você já lançou continua guardado no aparelho.</p>' +
      '<button type="button" class="btn primario" id="carga-tentar">Tentar de novo</button>' +
      (n >= 1 && navigator.onLine ? '<button type="button" class="btn" id="carga-zero">Baixar o app de novo</button>' +
        '<p class="mudo">Use se tentar de novo não resolver. Precisa de internet.</p>' : '') +
      '</div>';
    document.getElementById('carga-tentar').addEventListener('click', function () {
      sessionStorage.setItem(CHAVE, String(n + 1));
      location.reload();
    });
    var zero = document.getElementById('carga-zero');
    if (zero) zero.addEventListener('click', function () {
      sessionStorage.setItem(CHAVE, String(n + 1));
      var fim = function () { location.reload(); };
      if (window.caches && caches.keys) {
        caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }).then(fim, fim);
      } else fim();
    });
  }

  // o app avisa que não consegue abrir (ex.: vendor/supabase.js não chegou)
  window.pisciCargaFalhou = function () { mostrar('app'); };

  // conta o tempo já aqui (o #root vem antes deste script): com um arquivo pendurado o navegador
  // nunca termina de abrir a página, e o DOMContentLoaded/load não chegariam
  var root0 = document.getElementById('root');
  inicial = root0 && root0.firstElementChild;
  setTimeout(function () { mostrar('tempo'); }, ESPERA_MS);
  // um arquivo de script do app não chegou (o módulo principal falha junto)
  window.addEventListener('error', function (e) {
    var t = e && e.target;
    if (t && t.tagName === 'SCRIPT') mostrar('script');
  }, true);
  // app aberto: zera as tentativas
  window.addEventListener('load', function () {
    setTimeout(function () { if (!mostrado && inicial && !inicial.isConnected) sessionStorage.removeItem(CHAVE); }, ESPERA_MS + 1000);
  });
})();
