# Conversão alimentar (sql/41), com o Supabase SIMULADO. Desde 17/12/2026 ela só existe na fazenda LIBERADA pelo
# administrador (fazendas.conversao_liberada, hoje só a São Carlos) e só para o DONO: ele informa a conversão e a
# previsão vira a conta do produtor (ração do ciclo = vivos × peso que falta × conversão; faltam = ciclo − já dada).
# Em qualquer outra fazenda, e para gerente/funcionário, a conversão nem aparece.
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

def sacos(kg): return f'{round(kg / 25):,}'.replace(',', '.')

def rodar(pw, papel, liberada):
    erros = []
    st = {'ca_faz': None if liberada and papel == 'dono' else 1.9, 'ca_tq': None, 'patches': [], 'desde': 0}
    perfil = {'id': U, 'nome': 'Zé', 'papel': papel, 'fazenda_id': F, 'ativo': True, 'fazendas': {'nome': 'Fazenda Sol'}}
    b = pw.chromium.launch(**LANCAR); ctx = b.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce'); pg = ctx.new_page()
    pg.on('pageerror', lambda e: erros.append(str(e)))
    def rota(route, req):
        u = req.url
        if not u.startswith(SB): return route.continue_()
        path = urlparse(u).path; obj = 'object' in (req.headers.get('accept') or ''); tab = path.split('/')[-1]
        j = lambda o, s=200: route.fulfill(status=s, content_type='application/json', body=json.dumps(o))
        if req.method == 'PATCH':
            corpo = json.loads(req.post_data or '{}'); st['patches'].append((tab, corpo))
            if tab == 'fazendas' and 'conversao_alimentar' in corpo: st['ca_faz'] = corpo['conversao_alimentar']
            if tab == 'tanques' and 'conversao_alimentar' in corpo: st['ca_tq'] = corpo['conversao_alimentar']
            return j([], 200)
        if '/rpc/' in path:
            if tab == 'salvar_ajuste_tecnico':  # sql/52: ajustes da fazenda pela função (dono e gerente)
                corpo = json.loads(req.post_data or '{}'); st['patches'].append(('fazendas', {corpo.get('p_campo'): corpo.get('p_valor')}))
                if corpo.get('p_campo') == 'conversao_alimentar': st['ca_faz'] = corpo.get('p_valor')
                return j(None)
            if tab == 'resumo_lotes': return j([{'lote_id': L, 'racao_kg': 9000, 'mortos': 500, 'despescados': 0, 'transferidos': 0, 'ultimo_peso_medio_kg': 0.8, 'racao_desde_bio_kg': st['desde'], 'ultima_biometria': '2026-11-10'}])
            return j([{'saldo_kg': 5000, 'consumo_7d_kg': 70}] if tab == 'saldo_racao' else False if tab == 'eh_admin' else None if tab in ('plano_atual', 'meu_suporte') else [])
        if tab == 'usuarios': return j(perfil if obj else [perfil])
        if tab == 'tanques': return j([{'id': T, 'nome': 'Tanque 3', 'area_ha': 1, 'peso_venda_kg': None, 'conversao_alimentar': st['ca_tq']}])
        if tab == 'lotes': return j([{'id': L, 'tanque_id': T, 'tipo': 'engorda', 'especie': 'Tambaqui', 'data_entrada': '2026-07-01', 'quantidade_inicial': 10000, 'peso_inicial_kg': 1000, 'ativo': True, 'tanques': {'nome': 'Tanque 3'}}])
        if tab == 'resumo_lotes': return j([{'lote_id': L, 'racao_kg': 9000, 'mortos': 500, 'despescados': 0, 'transferidos': 0, 'ultimo_peso_medio_kg': 0.8, 'racao_desde_bio_kg': st['desde'], 'ultima_biometria': '2026-11-10'}])
        if tab == 'biometrias' and req.method == 'GET': return j([{'id': 'b1', 'lote_id': L, 'data': '2026-11-10', 'peso_amostra_kg': 40, 'quantidade_amostrada': 50, 'registrado_por': U, 'criado_em': '2026-11-10T10:00:00Z'}])
        if tab == 'mortalidade' and req.method == 'GET': return j([{'id': 'm1', 'lote_id': L, 'data': '2026-10-01', 'quantidade': 500, 'registrado_por': U, 'criado_em': '2026-10-01T10:00:00Z'}])
        if tab == 'racao_consumo' and req.method == 'GET' and st['desde']:
            return j([{'id': 'r1', 'lote_id': L, 'tanque_id': T, 'data': '2026-09-01', 'quantidade_kg': 9000, 'registrado_por': U}, {'id': 'r2', 'lote_id': L, 'tanque_id': T, 'data': '2026-11-20', 'quantidade_kg': st['desde'], 'registrado_por': U}])
        if tab == 'usuario_tanques': return j([{'usuario_id': U, 'tanque_id': T}])
        if tab == 'fazendas':
            linha = {'kg_saco': 25, 'peso_venda_kg': 2.5, 'conversao_alimentar': st['ca_faz'], 'conversao_liberada': liberada}
            return j(linha if obj else [linha])
        return j(None if obj else [])
    ctx.route('**/*', rota)
    s = {'access_token': 'x', 'refresh_token': 'y', 'token_type': 'bearer', 'expires_in': 2592000, 'expires_at': int(time.time()) + 2592000, 'user': {'id': U, 'aud': 'authenticated'}}
    pg.add_init_script(f"if (!localStorage.getItem('sb-ppvliseblxpsepmeknnl-auth-token')) localStorage.setItem('sb-ppvliseblxpsepmeknnl-auth-token', {json.dumps(json.dumps(s))});")
    def sugestao():
        pg.goto(BASE + '#/mais'); pg.wait_for_timeout(200); pg.goto(BASE + f'#/lancar?tipo=racao&tanque={T}')
        pg.wait_for_selector('#sug-racao:not([hidden])', timeout=15000); pg.wait_for_timeout(400)
        return pg.inner_text('#sug-racao')
    falta = lambda: pg.locator('.ra-falta').first.inner_text() if pg.locator('.ra-falta').count() else ''
    def tanque():
        pg.goto(BASE + '#/mais'); pg.wait_for_timeout(200); pg.goto(BASE + f'#/t/{T}'); pg.wait_for_selector('.td-prev', timeout=15000); pg.wait_for_timeout(500)

    pg.goto(BASE + '#/'); pg.wait_for_selector('nav.abas', timeout=20000); pg.wait_for_timeout(1500)
    tanque()
    cv = lambda: 'conversão' in falta().lower()
    checa(('Pela tabela' in falta() or 'Tabela:' in falta()), f'{papel}/{"liberada" if liberada else "outra fazenda"}: previsão pela tabela ({falta()!r})')
    if papel == 'dono' and liberada:
        checa(not cv(), 'São Carlos sem conversão informada: nada de conversão na previsão')
        pg.goto(BASE + '#/mais'); pg.wait_for_selector('#f-conv', state='attached', timeout=10000)
        checa('não informada' in pg.inner_text('#view').lower(), 'Fazenda › Conversão alimentar: "não informada"')
        pg.click('details:has(#f-conv) summary'); pg.fill('#conv', '9'); pg.click('#f-conv button[type=submit]'); pg.wait_for_timeout(300)
        checa(st['ca_faz'] is None and 'entre 0,5 e 5' in pg.inner_text('#toast'), 'conversão 9 é recusada na tela')
        pg.fill('#conv', '1,9'); pg.click('#f-conv button[type=submit]'); pg.wait_for_timeout(1200)
        checa(st['ca_faz'] == 1.9, f'dono salva a conversão da fazenda: 1,9 ({st["ca_faz"]})')
        checa('1,9 kg de ração por kg de peixe' in pg.inner_text('#view'), 'Fazenda mostra "1,9 kg de ração por kg de peixe"')
        tanque()
        esperado = sacos(9500 * (2.5 - 0.8) * 1.9)
        checa(esperado in falta() and 'conversão 1,9 da fazenda' in falta().lower() and 'no ciclo' in falta(), f'tanque: faltam {esperado} sacos = ciclo 9.500 vivos × 1,7 kg × 1,9 − já dada ({falta()!r})')
        pg.goto(BASE + f'#/relatorio/{L}'); pg.wait_for_timeout(2500)
        checa(esperado in pg.inner_text('#view') and 'conversão 1,9 da fazenda' in pg.inner_text('#view').lower(), 'relatório do lote mostra a mesma previsão')
        tanque(); pg.click('[data-conv]'); pg.wait_for_selector('.dialogo input', timeout=5000)
        pg.fill('.dialogo input', '2,2'); pg.click('.dialogo button[type=submit]'); pg.wait_for_timeout(1800)
        checa(st['ca_tq'] == 2.2, f'dono salva a conversão do tanque: 2,2 ({st["ca_tq"]})')
        esperado = sacos(9500 * 1.7 * 2.2)
        checa(esperado in falta() and 'conversão 2,2 deste tanque' in falta().lower(), f'tanque usa a própria conversão: {esperado} sacos ({falta()!r})')
        pg.click('[data-conv]'); pg.wait_for_selector('.dialogo input', timeout=5000)
        pg.fill('.dialogo input', ''); pg.click('.dialogo button[type=submit]'); pg.wait_for_timeout(1800)
        checa(st['ca_tq'] is None and 'conversão 1,9 da fazenda' in falta().lower(), 'apagar a do tanque volta para a da fazenda')
        # peso único: com ração dada depois da pesagem, o topo, a barra da despesca e o relatório usam o peso da conversão
        st['desde'] = 5000; tanque()
        heroi = pg.locator('.td-hero > div').first.inner_text(); trilho = pg.locator('.td-prev .h-trilho-leg').first.inner_text()
        checa('1,08' in heroi and 'pela conversão 1,9' in heroi.lower() and 'pesado 800 g' in heroi, f'topo do tanque: peso de hoje pela conversão (≈ 1,08 kg): {heroi!r}')
        checa(trilho.startswith('1,1 kg de 2,5 kg'), f'barra da despesca usa o mesmo peso: {trilho!r}')
        checa('1,1 kg' in falta() and '1.027' in falta(), f'quadro da ração: o mesmo peso de hoje e 1.027 sacos: {falta()!r}')
        pg.goto(BASE + f'#/relatorio/{L}'); pg.wait_for_timeout(2500); rel = pg.inner_text('#view')
        checa('1,08' in rel and 'pela conversão 1,9' in rel.lower(), 'relatório do lote: peso de hoje pela conversão')
        sg = sugestao()  # 9.500 vivos × 1,077 kg × 1,9% = 194 kg (pela tabela seria 9.500 × 0,8 × 2,2% = 167)
        checa('194 kg' in sg and 'peso pela conversão' in sg.lower(), f'sugestão de ração do dia pelo peso da conversão: {sg!r}')
        st['desde'] = 0
    else:
        quem = f'{papel}/{"São Carlos" if liberada else "outra fazenda"}'
        checa(not cv() and 'no ciclo' not in falta(), f'{quem}: previsão sem conversão, mesmo com 1,9 gravado ({falta()!r})')
        checa(pg.locator('[data-conv]').count() == 0, f'{quem}: sem botão "Conversão" no tanque')
        pg.goto(BASE + f'#/relatorio/{L}'); pg.wait_for_timeout(2500)
        checa('conversão 1,9' not in pg.inner_text('#view').lower() and 'no ciclo' not in pg.inner_text('#view'), f'{quem}: relatório sem a conta da conversão')
        pg.goto(BASE + '#/mais'); pg.wait_for_timeout(1200)
        checa(pg.locator('#f-conv').count() == 0 and 'Conversão alimentar' not in pg.inner_text('#view'), f'{quem}: Fazenda sem o cartão "Conversão alimentar"')
        st['desde'] = 5000; tanque(); heroi = pg.locator('.td-hero > div').first.inner_text()
        checa('pela conversão' not in heroi.lower() and 'pela ração' in heroi.lower(), f'{quem}: peso de hoje pela tabela, sem conversão: {heroi!r}')
        sg = sugestao()
        checa('167 kg' in sg and 'conversão' not in sg.lower(), f'{quem}: sugestão de ração pela última pesagem: {sg!r}')
        st['desde'] = 0
        tanque()
    checa(not pg.evaluate('document.documentElement.scrollWidth > innerWidth'), f'{papel}: tela do tanque sem rolar para o lado')
    checa(not erros, f'{papel}: nenhum erro de JavaScript' + ('' if not erros else ': ' + ' | '.join(erros[:2])))
    b.close()

with sync_playwright() as pw:
    for p, lib in (('dono', True), ('dono', False), ('gerente', True), ('funcionario', True)): rodar(pw, p, lib)
print('RESULTADO:', 'TUDO OK' if ok else 'COM FALHAS')
