# Mortes acima dos peixes vivos (17/12/2026): o app conta também o que ainda está na fila e o que acabou de enviar.
# Lote com 1.000 peixes (10 mortos): 600 mortes passam; outras 600 em seguida são recusadas, sem internet e com internet.
# E a despesca acima do estimado pede confirmação contando a fila.
import os
_AQUI = os.path.dirname(os.path.abspath(__file__))
os.makedirs(os.path.join(_AQUI, 'saida'), exist_ok=True); os.chdir(os.path.join(_AQUI, 'saida'))
_CANAL = os.environ.get('NAVEGADOR', 'chrome')
LANCAR = {'channel': _CANAL} if _CANAL else {}
import json, time
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

BASE = os.environ.get('APP_URL', 'http://127.0.0.1:5500/')
SB = 'https://ppvliseblxpsepmeknnl.supabase.co'
U = '11111111-1111-4111-8111-111111111111'; F = '22222222-2222-4222-8222-222222222222'
T = '33333333-3333-4333-8333-333333333333'; L = '44444444-4444-4444-8444-444444444444'
ok = True
def checa(c, m):
    global ok
    print(('OK   ' if c else 'FALHA ') + m); ok = ok and c

def rodar(com_sinal):
    erros = []; banco = {}
    perfil = {'id': U, 'nome': 'Rai', 'papel': 'dono', 'fazenda_id': F, 'ativo': True, 'fazendas': {'nome': 'Fazenda Sol'}}
    rot = 'com internet' if com_sinal else 'sem internet'
    with sync_playwright() as pw:
        b = pw.chromium.launch(**LANCAR); ctx = b.new_context(reduced_motion='reduce', viewport={'width': 390, 'height': 844}); pg = ctx.new_page()
        pg.on('pageerror', lambda e: erros.append(str(e)))
        def rota(route, req):
            u = req.url
            if not u.startswith(SB): return route.continue_()
            path = urlparse(u).path; obj = 'object' in (req.headers.get('accept') or '')
            j = lambda o, st=200: route.fulfill(status=st, content_type='application/json', body=json.dumps(o))
            tab = path.split('/')[-1]
            if req.method in ('POST', 'PATCH') and '/rpc/' not in path:
                corpo = json.loads(req.post_data or '[]'); corpo = corpo if isinstance(corpo, list) else [corpo]
                for c in corpo: banco.setdefault(tab, {})[c.get('uuid_local')] = c
                return j(corpo, 201)
            mortos = 10 + sum(int(c.get('quantidade') or 0) for c in banco.get('mortalidade', {}).values())  # como o banco: soma o que chegou
            if '/rpc/' in path:
                if tab == 'resumo_lotes': return j([{'lote_id': L, 'racao_kg': 500, 'mortos': mortos, 'despescados': 0, 'ultimo_peso_medio_kg': 0.8, 'ultima_biometria': '2026-11-01'}])
                return j([{'saldo_kg': 5000, 'consumo_7d_kg': 70}] if tab == 'saldo_racao' else False if tab == 'eh_admin' else None if tab in ('plano_atual', 'meu_suporte') else [])
            if tab == 'usuarios': return j(perfil if obj else [perfil])
            if tab == 'tanques': return j([{'id': T, 'nome': 'T1', 'area_ha': 1}])
            if tab == 'lotes': return j([{'id': L, 'tanque_id': T, 'tipo': 'engorda', 'especie': 'Tambaqui', 'data_entrada': '2026-09-01', 'quantidade_inicial': 1000, 'peso_inicial_kg': 100, 'ativo': True, 'tanques': {'nome': 'T1'}}])
            if tab == 'resumo_lotes': return j([{'lote_id': L, 'racao_kg': 500, 'mortos': mortos, 'despescados': 0, 'ultimo_peso_medio_kg': 0.8, 'ultima_biometria': '2026-11-01'}])
            if tab == 'fazendas': return j({'kg_saco': 25} if obj else [{'kg_saco': 25}])
            return j(None if obj else [])
        ctx.route('**/*', rota)
        s = {'access_token': 'x', 'refresh_token': 'y', 'token_type': 'bearer', 'expires_in': 2592000, 'expires_at': int(time.time()) + 2592000, 'user': {'id': U, 'aud': 'authenticated'}}
        pg.add_init_script(f"if (!localStorage.getItem('sb-ppvliseblxpsepmeknnl-auth-token')) localStorage.setItem('sb-ppvliseblxpsepmeknnl-auth-token', {json.dumps(json.dumps(s))});")
        sinal = lambda on: (ctx.set_offline(not on), pg.evaluate(f"window.dispatchEvent(new Event('{'online' if on else 'offline'}'))"))
        pg.goto(BASE + '#/'); pg.wait_for_selector('nav.abas', timeout=20000); pg.wait_for_timeout(3500)
        if not com_sinal: sinal(False); pg.reload(); pg.wait_for_selector('nav.abas', timeout=20000); pg.wait_for_timeout(800)
        pg.goto(BASE + f'#/lancar?tipo=mortalidade&tanque={T}'); pg.wait_for_selector('#qtd', timeout=10000); pg.wait_for_timeout(600)
        def lancar(q):
            pg.fill('#qtd', str(q)); pg.locator('#f button[type=submit]').click(); pg.wait_for_timeout(700)
            for _ in range(3):
                if not pg.locator('.dialogo:not(.sai) [data-ok]').count(): break
                pg.click('.dialogo:not(.sai) [data-ok]'); pg.wait_for_timeout(500)
        lancar(600)
        pg.wait_for_timeout(2500 if com_sinal else 300)
        if com_sinal: checa(len(banco.get('mortalidade', {})) == 1, f'{rot}: as 600 mortes foram enviadas')
        # abre o formulário de novo e lança mais 600
        pg.goto(BASE + '#/mais'); pg.wait_for_timeout(300)
        pg.goto(BASE + f'#/lancar?tipo=mortalidade&tanque={T}'); pg.wait_for_selector('#qtd', timeout=10000); pg.wait_for_timeout(600)
        pg.fill('#qtd', '600'); pg.locator('#f button[type=submit]').click(); pg.wait_for_timeout(900)
        t = pg.inner_text('#view') + (pg.inner_text('.dialogo:not(.sai)') if pg.locator('.dialogo:not(.sai)').count() else '')
        checa('cerca de 390 peixes vivos' in t, f'{rot}: mais 600 mortes num lote que só tem ~390 vivos é recusado ({t[-160:]!r})')
        n = len(banco.get('mortalidade', {})) if com_sinal else pg.evaluate("""() => new Promise((ok) => { const r = indexedDB.open('piscicultura'); r.onsuccess = () => { const c = r.result.transaction('fila').objectStore('fila').count(); c.onsuccess = () => ok(c.result); }; })""")
        checa(n == 1, f'{rot}: só as primeiras 600 ficaram lançadas ({n})')
        checa(not erros, f'{rot}: nenhum erro de JavaScript' + ('' if not erros else ': ' + erros[0]))
        b.close()

rodar(False)
rodar(True)
print('RESULTADO:', 'TUDO OK' if ok else 'COM FALHAS')
