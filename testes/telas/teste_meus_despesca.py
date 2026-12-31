# Gerente: despesca antiga na lista "Meus lançamentos" tem "Cliente e preço", que abre direto a janela (pedido do Victor, 30/12/2026)
# Venda na despesca (tabela despesca_vendas, sql/28; desde o sql/51 o gerente também DIGITA o preço, pela função
# registrar_venda_despesca, sem ver a receita), com o Supabase SIMULADO: preço, comprador, receita, validações, envio,
# relatório, PDF, correção, gerente que só digita e funcionário sem dinheiro.
import os
_ARQ = os.path.abspath(__file__)
_PRE = open(os.path.join(os.path.dirname(_ARQ), 'teste_despesca.py'), encoding='utf-8').read().split('with sync_playwright() as pw:')[0]
exec(_PRE)
SEM = {'tabela': False, 'recusa': False, 'semfuncao': False}
_rota = rota
def rota(route, req):
    if '/rest/v1/rpc/registrar_venda_despesca' in req.url:
        if SEM['tabela'] or SEM['semfuncao']:
            return route.fulfill(status=404, content_type='application/json', body=json.dumps({'code': 'PGRST202', 'message': 'Could not find the function public.registrar_venda_despesca'}))
        a = json.loads(req.post_data or '{}'); body = {'despesca_uuid': a.get('p_despesca'), 'preco_kg': a.get('p_preco'), 'comprador': a.get('p_comprador')}
        est['posts'].append(('despesca_vendas', body)); est['posts'].append(('rpc_venda', body))
        if SEM['recusa']: return route.fulfill(status=400, content_type='application/json', body=json.dumps({'code': 'P0001', 'message': 'Só o dono e o gerente informam o preço da despesca'}))
        est['despesca_vendas'] = [v for v in est.get('despesca_vendas', []) if v['despesca_uuid'] != body['despesca_uuid']] + [body]
        return route.fulfill(status=204, body='')
    if '/rest/v1/rpc/despesca_compradores' in req.url:
        a = json.loads(req.post_data or '{}'); us = set(a.get('p_despescas') or [])
        return route.fulfill(status=200, content_type='application/json', body=json.dumps([{'despesca_uuid': v['despesca_uuid'], 'comprador': v.get('comprador'), 'tem_preco': v.get('preco_kg') is not None} for v in est.get('despesca_vendas', []) if v['despesca_uuid'] in us]))
    if '/rest/v1/despesca_vendas' in req.url:
        if SEM['tabela']:
            return route.fulfill(status=404, content_type='application/json', body=json.dumps({'code': 'PGRST205', 'message': "Could not find the table 'public.despesca_vendas'"}))
        if req.method == 'POST':
            body = json.loads(req.post_data or '{}'); body = body[0] if isinstance(body, list) else body
            est['posts'].append(('despesca_vendas', body))
            if SEM['recusa']: return route.fulfill(status=403, content_type='application/json', body=json.dumps({'code': '42501', 'message': 'new row violates row-level security policy for table "despesca_vendas"'}))
            est['despesca_vendas'] = [v for v in est.get('despesca_vendas', []) if v['despesca_uuid'] != body['despesca_uuid']] + [body]
            return route.fulfill(status=201, content_type='application/json', body='[]')
        if req.method == 'GET':
            return route.fulfill(status=200, content_type='application/json', body=json.dumps(est.get('despesca_vendas', [])))
    if '/rest/v1/despescas' in req.url and req.method == 'POST':
        body = json.loads(req.post_data or '{}')
        if 'preco_kg' in body or 'comprador' in body or '_venda' in body:  # como o banco real depois do sql/22: a despesca não tem mais essas colunas
            est['posts'].append(('despescas_recusada', body))
            return route.fulfill(status=400, content_type='application/json', body=json.dumps({'code': 'PGRST204', 'message': "Could not find the 'preco_kg' column of 'despescas'"}))
    return _rota(route, req)
def abrir_em(b, papel):
    est.update(novo_estado(papel)); est['despesca_vendas'] = []
    pg = b.new_page(reduced_motion='reduce', viewport={'width': 390, 'height': 844}, accept_downloads=True, locale='pt-BR')
    pg.on('pageerror', lambda e: erros_js.append(str(e))); pg.route('**/*', rota)
    pg.add_init_script(f"localStorage.setItem('sb-ppvliseblxpsepmeknnl-auth-token', {json.dumps(json.dumps(sessao))});")
    pg.goto(BASE + '#/'); pg.wait_for_selector('#view', timeout=20000); pg.wait_for_timeout(800); return pg
def form(pg):
    pg.goto(BASE + '#/mais'); pg.wait_for_timeout(300); pg.goto(BASE + f'#/lancar?tipo=despesca&tanque={T}'); pg.wait_for_selector('#desp-qtd', timeout=15000); pg.wait_for_timeout(400)
desp = lambda: [x for t, x in est['posts'] if t == 'despescas']
vend = lambda: [x for t, x in est['posts'] if t == 'despesca_vendas']
UL = '55555555-5555-4555-8555-000000000001'
LINHA = {'id': 'd1', 'uuid_local': UL, 'data': '2026-11-01', 'tipo': 'parcial', 'quantidade': 500, 'peso_bruto_kg': 2000, 'peso_liquido_kg': None, 'registrado_por': U}
LINHA2 = {**LINHA, 'id': 'd2', 'uuid_local': '55555555-5555-4555-8555-000000000002', 'peso_bruto_kg': 100, 'quantidade': 20}
VENDA = {'despesca_uuid': UL, 'preco_kg': 9.5, 'comprador': 'Peixaria Rio'}

import datetime
with sync_playwright() as pw:
    b = pw.chromium.launch(**LANCAR)
    pg = abrir_em(b, 'gerente')
    L = dict(LINHA); L['criado_em'] = (datetime.datetime.now().astimezone()-datetime.timedelta(days=1)).isoformat(); L['lote_id'] = L1
    est['despescas'] = [L]; est['despesca_vendas'] = []
    pg.goto(BASE + '#/meus'); pg.wait_for_timeout(2500)
    bt = pg.locator('a:has-text("Cliente e preço")')
    checa(bt.count() == 1, 'gerente: despesca na lista da Início tem o botão Cliente e preço')
    pg.screenshot(path='meus_cliente_preco.png', full_page=True)
    if bt.count():
        bt.first.click(); pg.wait_for_selector('.dialogo form', timeout=15000); pg.wait_for_timeout(400)
        checa(pg.locator('.dialogo [name=comprador]').count() == 1, 'o botão abre direto a janela de cliente e preço desta despesca')
        pg.screenshot(path='meus_cliente_janela.png')
        pg.fill('.dialogo [name=comprador]', 'Galpão Manaus'); pg.locator('.dialogo button[type=submit]').click(); pg.wait_for_timeout(2500)
        checa(pg.locator('.dialogo form').count() == 0, 'depois de salvar, a janela não abre de novo')
        rv = [x for t, x in est['posts'] if t == 'rpc_venda']
        checa(rv and rv[-1]['comprador'] == 'Galpão Manaus', f'o cliente foi gravado {rv[-1:]}')
        pg.go_back(); pg.wait_for_timeout(1500); bt = pg.locator('a:has-text("Cliente e preço")')
        if bt.count():
            bt.first.click(); pg.wait_for_timeout(2500)
            checa(pg.locator('.dialogo form').count() == 1, 'voltar e tocar de novo em Cliente e preço abre a janela outra vez')
    b.close()
print('RESULTADO: TUDO OK' if ok else 'RESULTADO: HOUVE FALHA')
