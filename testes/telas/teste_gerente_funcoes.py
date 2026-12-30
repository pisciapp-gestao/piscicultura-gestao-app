# Gerente com as 4 funções novas (sql/52, 30/12/26): Equipe (só funcionários), Placas QR, Ajustes técnicos e Histórico (só ver). Supabase SIMULADO.
import os
# Onde o app está rodando (python -m http.server 5500 na pasta do projeto) e qual navegador usar.
# NAVEGADOR=chrome usa o Chrome instalado; NAVEGADOR= (vazio) usa o Chromium do Playwright (playwright install chromium).
_AQUI = os.path.dirname(os.path.abspath(__file__))
os.makedirs(os.path.join(_AQUI, 'saida'), exist_ok=True); os.chdir(os.path.join(_AQUI, 'saida'))
_CANAL = os.environ.get('NAVEGADOR', 'chrome')
LANCAR = {'channel': _CANAL} if _CANAL else {}
import json, time
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

BASE = os.environ.get('APP_URL', 'http://127.0.0.1:5500/')
SB = 'https://ppvliseblxpsepmeknnl.supabase.co'
D = '11111111-1111-4111-8111-111111111111'; FN = '77777777-7777-4777-8777-777777777777'
F = '22222222-2222-4222-8222-222222222222'; T = '33333333-3333-4333-8333-333333333333'; L = '44444444-4444-4444-8444-444444444444'
G = '55555555-5555-4555-8555-555555555555'; G2 = '66666666-6666-4666-8666-666666666666'
ok = True
def checa(c, m):
    global ok
    print(('OK   ' if c else 'FALHA ') + m); ok = ok and c

HIST = [
  {'id': 1, 'tabela': 'lotes', 'registro_id': L, 'acao': 'excluiu', 'operacao': 100, 'quem': D, 'quando': '2026-12-20T14:05:00+00:00', 'restaurado_em': None, 'depois': None,
   'antes': {'id': L, 'tanque_id': T, 'tipo': 'engorda', 'especie': 'Tambaqui', 'data_entrada': '2026-09-01'}},
  {'id': 2, 'tabela': 'biometrias', 'registro_id': 'b2', 'acao': 'alterou', 'operacao': 103, 'quem': D, 'quando': '2026-12-17T09:00:00+00:00', 'restaurado_em': None,
   'antes': {'id': 'b2', 'lote_id': L, 'data': '2026-12-01', 'quantidade_amostrada': 10, 'peso_amostra_kg': 1}, 'depois': {'id': 'b2', 'lote_id': L, 'data': '2026-12-01', 'quantidade_amostrada': 20, 'peso_amostra_kg': 1}},
]
EQUIPE = [{'id': D, 'nome': 'Dona Ana', 'papel': 'dono', 'ativo': True}, {'id': G, 'nome': 'Victor', 'papel': 'gerente', 'ativo': True},
          {'id': G2, 'nome': 'Outro Gerente', 'papel': 'gerente', 'ativo': True}, {'id': FN, 'nome': 'Zé', 'papel': 'funcionario', 'ativo': True}]

def abrir(pw, uid, papel, est, larg=390):
    b = pw.chromium.launch(**LANCAR); pg = b.new_page(reduced_motion='reduce', viewport={'width': larg, 'height': 900})
    est.setdefault('rpc', []); est.setdefault('fora', []); est.setdefault('erros', []); est.setdefault('patch', [])
    pg.on('pageerror', lambda e: est['erros'].append(str(e)))
    eu = next(x for x in EQUIPE if x['id'] == uid)
    perfil = {**eu, 'fazenda_id': F, 'fazendas': {'nome': 'Fazenda Sol'}}
    def rota(route, req):
        u = req.url
        if not u.startswith(SB):
            return route.continue_() if (u.startswith(BASE) or 'cdn' in u or 'jsdelivr' in u or 'unpkg' in u or 'fonts.g' in u) else (est['fora'].append(u), route.abort())[1]
        p = urlparse(u); path = p.path; obj = 'object' in (req.headers.get('accept') or '')
        js = lambda o, st=200: route.fulfill(status=st, content_type='application/json', body=json.dumps(o))
        if '/rpc/' in path:
            fn = path.split('/')[-1]; body = json.loads(req.post_data or '{}'); est['rpc'].append((fn, body))
            if fn == 'criar_convite': return js('tok123')
            if fn == 'nomes_equipe': return js([{'id': x['id'], 'nome': x['nome']} for x in EQUIPE])
            if fn == 'saldo_racao': return js([{'saldo_kg': 0, 'consumo_7d_kg': 0}])
            if fn in ('equipe_salvar_funcionario', 'salvar_ajuste_tecnico'): return js(None)
            return js(None if fn == 'plano_atual' else [])
        if req.method in ('PATCH', 'POST', 'DELETE'): est['patch'].append((req.method, path))
        tab = path.split('/')[-1]
        if tab == 'historico': return js(HIST)
        if tab == 'usuarios':
            q = parse_qs(p.query)
            return js(perfil if obj else [perfil] if q.get('id') == ['eq.' + uid] else EQUIPE)
        if tab == 'usuario_tanques': return js([{'usuario_id': FN, 'tanque_id': T}, {'usuario_id': G, 'tanque_id': T}])
        if tab == 'tanques': return js([{'id': T, 'nome': 'T1', 'area_ha': None, 'peso_venda_kg': None, 'conversao_alimentar': None}])
        if tab == 'lotes': return js([{'id': 'l9', 'tanque_id': T, 'tipo': 'engorda', 'especie': 'Tilápia', 'data_entrada': '2026-10-01', 'quantidade_inicial': 10, 'peso_inicial_kg': 1, 'ativo': True}])
        if tab == 'fazendas': return js({'kg_saco': 25, 'teste_ate': None, 'logo': None, 'placas_liberadas': True, 'peso_venda_kg': 3, 'whatsapp_visitantes': None, 'preco_kg': 9} if obj else [{'kg_saco': 25}])
        return js([])
    pg.route('**/*', rota)
    s = {'access_token': 'x', 'refresh_token': 'y', 'token_type': 'bearer', 'expires_in': 2592000, 'expires_at': int(time.time()) + 2592000, 'user': {'id': uid, 'aud': 'authenticated'}}
    pg.add_init_script(f"localStorage.setItem('sb-ppvliseblxpsepmeknnl-auth-token', {json.dumps(json.dumps(s))});")
    return b, pg

with sync_playwright() as pw:
    for larg in (390, 1366):
        est = {}; b, pg = abrir(pw, G, 'gerente', est, larg)
        pg.goto(BASE + '#/mais'); pg.wait_for_selector('#view a[href="#/equipe"]', timeout=20000); pg.wait_for_timeout(500)
        v = pg.inner_text('#view')
        checa(all(pg.locator(f'#view a[href="{h}"]').count() for h in ('#/equipe', '#/placas', '#/historico')), f'{larg}px gerente: Fazenda mostra Equipe, Placas e Histórico')
        checa(pg.locator('#view a[href="#/plano"]').count() == 0 and 'Preço do peixe' not in v and 'Logo da fazenda' not in v and 'Cópia de segurança' not in v, f'{larg}px gerente: sem Meu plano, preço do peixe, logo e cópia de segurança')
        checa('Peso do saco de ração' in v and 'Peso de venda' in v, f'{larg}px gerente: vê os ajustes técnicos (saco e peso de venda)')
        checa(not pg.evaluate('document.documentElement.scrollWidth > innerWidth'), f'{larg}px: Fazenda sem rolagem lateral')
        if larg == 390:
            pg.locator('summary:has-text("Peso do saco de ração")').click(); pg.fill('#kgsaco', '30'); pg.click('#f-saco button[type=submit]'); pg.wait_for_timeout(800)
            checa(('salvar_ajuste_tecnico', {'p_campo': 'kg_saco', 'p_valor': 30}) in est['rpc'] and not any('fazendas' in x[1] for x in est['patch']), 'gerente salva o peso do saco pela função (não mexe direto na fazenda)')
            pg.locator('summary:has-text("Peso de venda")').click(); pg.fill('#pesovenda', '3,5'); pg.click('#f-venda button[type=submit]'); pg.wait_for_timeout(800)
            checa(('salvar_ajuste_tecnico', {'p_campo': 'peso_venda_kg', 'p_valor': 3.5}) in est['rpc'], 'gerente salva o peso de venda pela função')
        # Equipe
        pg.goto(BASE + '#/equipe'); pg.wait_for_selector('#view details[data-uid]', timeout=15000); pg.wait_for_timeout(300)
        fz = pg.locator(f'#view details[data-uid="{FN}"]'); fz.locator('summary').click()
        checa(fz.locator('form').count() == 1 and fz.locator('[name=papel]').count() == 0, f'{larg}px equipe: funcionário tem formulário, sem trocar papel')
        for uid, nome in ((D, 'dono'), (G2, 'outro gerente')):
            d = pg.locator(f'#view details[data-uid="{uid}"]'); d.locator('summary').click()
            checa(d.locator('form').count() == 0 and 'Só o dono muda' in d.inner_text(), f'{larg}px equipe: {nome} sem formulário ("Só o dono muda")')
        checa(pg.locator('select#conv-papel').count() == 0 and 'para funcionário' in pg.locator('#d-convite').text_content(), f'{larg}px equipe: convite só de funcionário')
        if larg == 390:
            fz.locator('[name=ativo]').uncheck(); fz.locator('button[type=submit]').click(); pg.wait_for_timeout(800)
            checa(('equipe_salvar_funcionario', {'p_usuario': FN, 'p_ativo': False, 'p_tanques': [T]}) in est['rpc'], 'equipe: salvar o funcionário vai pela função do gerente ' + str([r for r in est['rpc'] if r[0] == 'equipe_salvar_funcionario']))
            checa(not any('usuarios' in x[1] or 'usuario_tanques' in x[1] for x in est['patch']), 'equipe: gerente não grava direto nas tabelas da equipe')
            pg.goto(BASE + '#/equipe'); pg.wait_for_selector('#b-convite', state='attached', timeout=15000)
            if not pg.locator('#b-convite').is_visible(): pg.locator('#d-convite summary').click()
            pg.click('#b-convite'); pg.wait_for_timeout(800)
            checa(('criar_convite', {'p_papel': 'funcionario'}) in est['rpc'] and pg.locator('#conv-novo').is_visible(), 'equipe: gerente gera link de convite de funcionário')
        checa(not pg.evaluate('document.documentElement.scrollWidth > innerWidth'), f'{larg}px: Equipe sem rolagem lateral')
        # Histórico
        pg.goto(BASE + '#/historico'); pg.wait_for_selector('.seg button[data-aba=lixeira]', timeout=15000); pg.wait_for_timeout(300)
        checa(pg.locator('[data-restaurar]').count() == 0 and 'peça ao dono' in pg.inner_text('#view') and pg.locator('#view .registros li').count() >= 1, f'{larg}px histórico: gerente vê a lixeira sem botão Restaurar')
        pg.click('.seg button[data-aba=alteracoes]'); pg.wait_for_timeout(400)
        checa(pg.locator('#view .registros li').count() >= 1, f'{larg}px histórico: gerente vê as alterações')
        # Placas
        pg.goto(BASE + '#/placas'); pg.wait_for_timeout(1500)
        checa('Só o dono' not in pg.inner_text('#view') and 'Placas com QR code' in pg.inner_text('#view'), f'{larg}px placas: gerente abre a tela das placas')
        if larg == 390: pg.screenshot(path='gerente_funcoes_390.png', full_page=True)
        checa(not est['erros'] and not est['fora'], f'{larg}px: sem erro de JavaScript nem requisição para fora {est["erros"][:1]}')
        b.close()
    # dono continua igual
    est = {}; b, pg = abrir(pw, D, 'dono', est)
    pg.goto(BASE + '#/mais'); pg.wait_for_selector('#view a[href="#/equipe"]', timeout=20000); pg.wait_for_timeout(400)
    v = pg.inner_text('#view')
    checa(pg.locator('#view a[href="#/plano"]').count() == 1 and 'Preço do peixe' in v and 'Logo da fazenda' in v, 'dono: continua com plano, preço e logo')
    pg.goto(BASE + '#/equipe'); pg.wait_for_selector('#view details[data-uid]', timeout=15000)
    checa(pg.locator('select#conv-papel').count() == 1 and pg.locator(f'#view details[data-uid="{G2}"] [name=papel]').count() == 1, 'dono: convida gerente e troca papel')
    pg.goto(BASE + '#/historico'); pg.wait_for_selector('.seg button[data-aba=lixeira]', timeout=15000); pg.wait_for_timeout(300)
    checa(pg.locator('[data-restaurar]').count() >= 1, 'dono: continua restaurando')
    # funcionário continua barrado
    b.close(); est = {}; b, pg = abrir(pw, FN, 'funcionario', est)
    for r in ('#/equipe', '#/historico', '#/placas'):
        pg.goto(BASE + r); pg.wait_for_timeout(1500)
        checa('Somente o dono' in pg.inner_text('#view') or 'Só o dono' in pg.inner_text('#view'), f'funcionário: {r} continua barrado')
    b.close()
print('RESULTADO:', 'TUDO OK' if ok else 'COM FALHAS')
if not ok: raise SystemExit(1)
