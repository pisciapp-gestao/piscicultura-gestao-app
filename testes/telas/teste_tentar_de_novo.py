# App que não abre (sinal fraco, js/carga.js): em vez de ficar em "Carregando…" para sempre, mostra "Tentar de novo".
# 1) um arquivo do app não chega: aviso na hora; tentar de novo com a internet de volta abre o app.
# 2) um arquivo fica pendurado: aviso depois de 20 s. 3) app normal: o aviso nunca aparece.
import os
# Onde o app está rodando (python -m http.server 5500 na pasta do projeto) e qual navegador usar.
# NAVEGADOR=chrome usa o Chrome instalado; NAVEGADOR= (vazio) usa o Chromium do Playwright (playwright install chromium).
_AQUI = os.path.dirname(os.path.abspath(__file__))
os.makedirs(os.path.join(_AQUI, 'saida'), exist_ok=True); os.chdir(os.path.join(_AQUI, 'saida'))
_CANAL = os.environ.get('NAVEGADOR', 'chrome')
LANCAR = {'channel': _CANAL} if _CANAL else {}
import json, time, datetime
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

BASE = os.environ.get('APP_URL', 'http://127.0.0.1:5500/')
SB = 'https://ppvliseblxpsepmeknnl.supabase.co'
U = '11111111-1111-4111-8111-111111111111'; F = '22222222-2222-4222-8222-222222222222'
T = '33333333-3333-4333-8333-333333333333'; L = '44444444-4444-4444-8444-444444444444'
hoje = datetime.date.today().isoformat()
ROTAS = ['#/', '#/t/' + T, '#/lancar', '#/lancar?tipo=biometria', '#/lancar?tipo=mortalidade', '#/relatorio', '#/relatorio/' + L, '#/relatorio/racao',
         '#/tanques', '#/tanque/' + T, '#/estoque', '#/equipe', '#/plano', '#/historico', '#/admin', '#/pendencias', '#/mais']
DADOS = {
  'tanques': [{'id': T, 'nome': 'T1'}],
  'lotes': [{'id': L, 'tanque_id': T, 'tipo': 'engorda', 'especie': 'Tambaqui', 'data_entrada': '2026-09-01', 'quantidade_inicial': 1000, 'peso_inicial_kg': 50, 'ativo': True, 'tanques': {'nome': 'T1'}}],
  'racao_consumo': [{'id': 'r1', 'data': '2026-10-10', 'quantidade_kg': 30, 'registrado_por': U, 'tanque_id': T}],
  'biometrias': [{'id': 'b1', 'data': '2026-10-05', 'peso_amostra_kg': 10, 'quantidade_amostrada': 50, 'registrado_por': U}],
  'mortalidade': [{'id': 'm1', 'data': '2026-10-06', 'quantidade': 3, 'causa': 'Temperatura', 'registrado_por': U}],
  'racao_estoque': [{'id': 'c1', 'data_compra': '2026-10-01', 'quantidade_kg': 500, 'custo_total': 1200, 'fornecedor': 'Agro X'}],
  'racao_contagens': [{'id': 'k1', 'data': '2026-10-01', 'contado_kg': 480, 'saldo_sistema_kg': 500, 'diferenca_kg': -20, 'obs': None, 'criado_em': '2026-10-01T10:00:00Z'}],
  'usuario_tanques': [], 'convites': [], 'historico': [], 'pacotes': [{'tanques_max': 5, 'nome': 'Até 5 tanques', 'preco_mensal': 200}],
}
ok = True
def checa(c, m):
    global ok
    print(('OK   ' if c else 'FALHA ') + m); ok = ok and c

def contexto(b, falhar=None, pendurar=None):
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce', service_workers='block')
    pg = ctx.new_page()
    perfil = {'id': U, 'nome': 'Teste', 'papel': 'dono', 'fazenda_id': F, 'ativo': True, 'fazendas': {'nome': 'Fazenda Sol'}}
    est = {'falhar': falhar, 'pendurar': pendurar}
    def rota(route, req):
        u = req.url
        if est['falhar'] and u.split('?')[0].endswith(est['falhar']): return route.abort()
        if est['pendurar'] and u.split('?')[0].endswith(est['pendurar']): return  # nunca responde
        if not u.startswith(SB): return route.continue_()
        path = urlparse(u).path; obj = 'object' in (req.headers.get('accept') or '')
        js = lambda o: route.fulfill(status=200, content_type='application/json', body=json.dumps(o))
        tab = path.split('/')[-1]
        if '/rpc/' in path: return js({'plano_atual': {'estado': 'ativo', 'valido_ate': '2027-01-01', 'em_uso': 1, 'limite': 5}}.get(tab, []))
        if tab == 'usuarios': return js(perfil if obj else [perfil])
        if tab == 'fazendas': return js({'kg_saco': 25} if obj else [{'kg_saco': 25}])
        return js(None if obj else [])
    ctx.route('**/*', rota)
    s = {'access_token': 'x', 'refresh_token': 'y', 'token_type': 'bearer', 'expires_in': 2592000, 'expires_at': int(time.time()) + 2592000, 'user': {'id': U, 'aud': 'authenticated'}}
    pg.add_init_script(f"localStorage.setItem('sb-ppvliseblxpsepmeknnl-auth-token', {json.dumps(json.dumps(s))});")
    return ctx, pg, est

with sync_playwright() as pw:
    b = pw.chromium.launch(**LANCAR)
    # 1) arquivo não chega
    ctx, pg, est = contexto(b, falhar='js/views/home.js')
    pg.goto(BASE + '#/')
    try: pg.wait_for_selector('.carga-falhou', timeout=8000); vis = True
    except Exception: vis = False
    checa(vis, 'arquivo do app não chegou: aparece "O app não abriu" na hora')
    checa(pg.locator('#carga-tentar').count() == 1 and pg.locator('#carga-zero').count() == 0, 'primeira vez: só o botão "Tentar de novo"')
    est['falhar'] = None
    pg.click('#carga-tentar')
    try: pg.wait_for_selector('nav.abas', timeout=20000); abriu = True
    except Exception: abriu = False
    checa(abriu and pg.locator('.carga-falhou').count() == 0, 'internet de volta: "Tentar de novo" abre o app')
    est['falhar'] = 'js/views/home.js'; pg.reload()
    pg.wait_for_selector('.carga-falhou', timeout=8000)
    checa(pg.locator('#carga-zero').count() == 1, 'depois de uma tentativa: aparece também "Baixar o app de novo"')
    ctx.close()
    # 2) arquivo pendurado
    ctx, pg, est = contexto(b, pendurar='js/calc.js')
    pg.goto(BASE + '#/', wait_until='commit')
    pg.wait_for_timeout(5000)
    checa(pg.locator('.carga-falhou').count() == 0, 'arquivo demorando: não avisa antes da hora')
    try: pg.wait_for_selector('.carga-falhou', timeout=25000); vis = True
    except Exception: vis = False
    checa(vis, 'arquivo pendurado: avisa depois de 20 s')
    ctx.close()
    # 3) app normal
    ctx, pg, est = contexto(b)
    pg.goto(BASE + '#/'); pg.wait_for_selector('nav.abas', timeout=20000)
    pg.wait_for_timeout(22000)
    checa(pg.locator('.carga-falhou').count() == 0 and pg.locator('nav.abas').count() == 1, 'app abriu normal: o aviso nunca aparece')
    # 4) app já aberto e sem sinal: o script do PDF (jsPDF) não chega -> não pode trocar a tela por "O app não abriu"
    est['falhar'] = 'vendor/jspdf.umd.min.js'
    pg.evaluate("() => { const s = document.createElement('script'); s.src = 'vendor/jspdf.umd.min.js?x=' + Date.now(); document.head.appendChild(s); }")
    pg.wait_for_timeout(1500)
    checa(pg.locator('.carga-falhou').count() == 0 and pg.locator('nav.abas').count() == 1, 'app aberto: script do PDF que não chega não derruba a tela')
    ctx.close()
    # 5) sem internet: não oferece "Baixar o app de novo" (apagaria a cópia e o app não abriria mais)
    ctx, pg, est = contexto(b, falhar='js/views/home.js')
    pg.goto(BASE + '#/'); pg.wait_for_selector('.carga-falhou', timeout=8000)
    pg.evaluate("() => sessionStorage.setItem('pisci-tentativas', '1')")
    pg.add_init_script("Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false, configurable: true })")
    pg.reload(); pg.wait_for_selector('.carga-falhou', timeout=8000)
    checa(pg.locator('#carga-zero').count() == 0, 'sem internet: sem o botão "Baixar o app de novo"')
    ctx.close(); b.close()
print('RESULTADO:', 'TUDO OK' if ok else 'COM FALHAS')
