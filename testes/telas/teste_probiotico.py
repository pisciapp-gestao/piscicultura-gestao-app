# Teste do relatório de Probiótico aplicado (30/12/2026): cartão em Relatórios, total por produto (g somado em kg),
# por tanque, aviso de tanque sem probiótico, filtro de tanque, período, PDF e CSV, celular. Supabase SIMULADO.
import os
_AQUI = os.path.dirname(os.path.abspath(__file__))
os.makedirs(os.path.join(_AQUI, 'saida'), exist_ok=True); os.chdir(os.path.join(_AQUI, 'saida'))
_CANAL = os.environ.get('NAVEGADOR', 'chrome')
LANCAR = {'channel': _CANAL} if _CANAL else {}
import json, time, datetime, io
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from pypdf import PdfReader

BASE = os.environ.get('APP_URL', 'http://127.0.0.1:5500/')
SB = 'https://ppvliseblxpsepmeknnl.supabase.co'
U = '11111111-1111-4111-8111-111111111111'; F = '22222222-2222-4222-8222-222222222222'
hoje = datetime.date.today(); dia = lambda n: (hoje - datetime.timedelta(days=n)).isoformat()
TQ = [('t1', 'Tanque 1', 'l1', 4000, 0.085), ('t2', 'Tanque 2', 'l2', 5000, 0.110), ('t3', 'Viveiro da Frente', 'l3', 6000, None)]
TANQUES = [{'id': t, 'nome': n} for t, n, *_ in TQ]
LOTES = [{'id': l, 'tanque_id': t, 'tipo': 'engorda', 'especie': 'Tambaqui', 'data_entrada': dia(40), 'quantidade_inicial': q, 'peso_inicial_kg': 100, 'ativo': True} for t, _, l, q, _ in TQ]
RESUMO = [{'lote_id': l, 'racao_kg': 0, 'mortos': 0, 'ultimo_peso_medio_kg': pm, 'ultima_biometria': dia(3) if pm else None, 'ultima_racao': dia(0)} for _, _, l, _, pm in TQ]
# hoje: T1 100 kg, T2 150 kg, Viveiro sem ração; ontem: T1 80, T2 120 (total 200 → hoje 250 = +25%)
RAC = [{'id': 'a', 'data': dia(0), 'tanque_id': 't1', 'quantidade_kg': 100}, {'id': 'b', 'data': dia(0), 'tanque_id': 't2', 'quantidade_kg': 150},
       {'id': 'c', 'data': dia(1), 'tanque_id': 't1', 'quantidade_kg': 80}, {'id': 'd', 'data': dia(1), 'tanque_id': 't2', 'quantidade_kg': 120}]
MAN = [
  {'id': 'm1', 'data': dia(0), 'lote_id': 'l1', 'produto': 'Bio Mix', 'dose': 500, 'unidade': 'g', 'via': 'racao', 'obs': None, 'registrado_por': U},
  {'id': 'm2', 'data': dia(2), 'lote_id': 'l1', 'produto': 'bio mix ', 'dose': 700, 'unidade': 'g', 'via': 'racao', 'obs': 'manhã', 'registrado_por': U},
  {'id': 'm3', 'data': dia(3), 'lote_id': 'l2', 'produto': 'Bio Mix', 'dose': 1.5, 'unidade': 'kg', 'via': 'agua', 'obs': None, 'registrado_por': U},
  {'id': 'm4', 'data': dia(5), 'lote_id': 'l2', 'produto': 'AquaPro', 'dose': 250, 'unidade': 'mL', 'via': 'agua', 'obs': None, 'registrado_por': U},
  {'id': 'm5', 'data': dia(20), 'lote_id': 'l1', 'produto': 'AquaPro', 'dose': 2, 'unidade': 'L', 'via': 'agua', 'obs': None, 'registrado_por': U},
]
ok = True
def checa(c, m):
    global ok
    print(('OK   ' if c else 'FALHA ') + m); ok = ok and c

errs = []
with sync_playwright() as pw:
    b = pw.chromium.launch(**LANCAR); ctx = b.new_context(reduced_motion='reduce', viewport={'width': 1200, 'height': 900}, accept_downloads=True); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    perfil = {'id': U, 'nome': 'Hugo', 'papel': 'dono', 'fazenda_id': F, 'ativo': True, 'fazendas': {'nome': 'Suvaco de cobra 2'}}
    def rota(route, req):
        u = req.url
        if not u.startswith(SB):
            if u.startswith(BASE) or 'cdn' in u or 'jsdelivr' in u or 'unpkg' in u or 'fonts.g' in u: return route.continue_()
            errs.append('fora: ' + u); return route.abort()
        path = urlparse(u).path; obj = 'object' in (req.headers.get('accept') or '')
        j = lambda o: route.fulfill(status=200, content_type='application/json', body=json.dumps(o))
        if '/rpc/' in path:
            fn = path.split('/')[-1]
            if fn == 'resumo_lotes': return j(RESUMO)
            if fn == 'saldo_racao': return j([{'saldo_kg': 1000, 'consumo_7d_kg': 450}])
            return j(False if fn == 'eh_admin' else None if fn == 'plano_atual' else [])
        tab = path.split('/')[-1]
        if tab == 'usuarios': return j(perfil if obj else [perfil])
        if tab == 'tanques': return j(TANQUES)
        if tab == 'lotes': return j(LOTES)
        if tab == 'manejos':
            from urllib.parse import parse_qs
            q = parse_qs(urlparse(u).query); d0 = (q.get('data') or ['gte.0000'])[0][4:]
            return j([m for m in MAN if m['data'] >= d0])
        if tab == 'nomes_equipe': return j([])
        if tab == 'fazendas': return j({'kg_saco': 25} if obj else [{'kg_saco': 25}])
        return j([])
    pg.route('**/*', rota)
    s = {'access_token': 'x', 'refresh_token': 'y', 'token_type': 'bearer', 'expires_in': 2592000, 'expires_at': int(time.time()) + 2592000, 'user': {'id': U, 'aud': 'authenticated'}}
    pg.add_init_script(f"localStorage.setItem('sb-ppvliseblxpsepmeknnl-auth-token', {json.dumps(json.dumps(s))});")

    def baixar_pdf():
        pg.click('#b-pdf'); pg.wait_for_selector('[data-baixar]', timeout=60000)
        with pg.expect_download() as dl: pg.click('[data-baixar]')
        a = dl.value; a.save_as(a.suggested_filename); texto = '\n'.join(p.extract_text() for p in PdfReader(a.path()).pages)
        pg.keyboard.press('Escape'); fechar = pg.locator('[data-fechar]')
        if fechar.count(): fechar.first.click()
        pg.wait_for_timeout(500)
        return a.suggested_filename, texto

    pg.goto(BASE + '#/relatorio'); pg.wait_for_selector('a.hub-card[href="#/relatorio/probiotico"]', timeout=40000); pg.wait_for_timeout(2500)
    checa(pg.locator('a.hub-card[href="#/relatorio/probiotico"]').count() == 1 and 'Probiótico aplicado' in pg.inner_text('.hub'), 'Relatórios tem o cartão "Probiótico aplicado"')
    pg.click('a.hub-card[href="#/relatorio/probiotico"]'); pg.wait_for_selector('#resumo .racao-total', timeout=40000); pg.wait_for_timeout(1500)
    r = pg.inner_text('#resumo'); c = pg.inner_text('#corpo')
    checa('5 aplicações' in r and '2 tanques' in r, f'30 dias: 5 aplicações em 2 tanques ({r!r})')
    checa('Bio Mix' in c and '2,7 kg' in c, 'Bio Mix junta "bio mix " e soma 500 g + 700 g + 1,5 kg = 2,7 kg')
    checa('2,25 L' in c, 'AquaPro: 250 mL + 2 L = 2,25 L')
    checa('Viveiro da Frente' in c and 'Sem probiótico' in c, 'aviso: Viveiro da Frente sem probiótico')
    checa('Na água' in c and 'Na ração' in c and 'manhã' in c and 'Hugo' in c, 'cada aplicação: ração/água, observação e quem lançou')
    pg.click('[data-per="7"]'); pg.wait_for_timeout(1200)
    r = pg.inner_text('#resumo'); c = pg.inner_text('#corpo')
    checa('4 aplicações' in r and '2,25 L' not in c and '250 mL' in c, '7 dias: a aplicação de 20 dias atrás sai')
    nome, texto = baixar_pdf()
    checa(nome == f'Probiótico aplicado - Suvaco de cobra 2 - {(hoje - datetime.timedelta(days=6)):%d-%m-%Y} a {hoje:%d-%m-%Y}.pdf', f'nome do PDF: {nome}')
    checa('Total por produto' in texto and 'Bio Mix' in texto and '2,7 kg' in texto and 'Tanque 1' in texto and 'Tanque 2' in texto, 'PDF: total por produto e os tanques')
    checa('Sem probiótico no período' in texto and 'Viveiro da Frente' in texto and 'por Hugo' in texto, 'PDF: aviso do tanque sem aplicação e quem gerou')
    pg.select_option('#tq', 't2'); pg.wait_for_timeout(1200)
    r = pg.inner_text('#resumo'); c = pg.inner_text('#corpo')
    checa('2 aplicações' in r and 'Tanque 2' in r and 'Tanque 1' not in c and 'Viveiro' not in c, 'filtro Tanque 2: só ele, sem aviso de outros tanques')
    nome, texto = baixar_pdf()
    checa(' - Tanque 2 - ' in nome and 'Tanque 1' not in texto, f'PDF do tanque: {nome}')
    with pg.expect_download() as dl: pg.click('#b-csv')
    csv = open(dl.value.path(), encoding='utf-8-sig').read()
    checa('"Data";"Tanque";"Produto";"Dose";"Unidade";"Aplicação";"Quem lançou"' in csv and '"1,5";"kg";"Na água"' in csv and '"1,5 kg"' in csv and 'Total por produto' in csv, 'CSV com as aplicações e o total por produto')
    pg.select_option('#tq', 't3'); pg.wait_for_timeout(1200)
    checa('Nenhuma aplicação' in pg.inner_text('#corpo') and pg.is_hidden('#acoes'), 'tanque sem probiótico: aviso e sem botão de PDF')
    pg.select_option('#tq', ''); pg.click('[data-per="datas"]'); pg.wait_for_timeout(1000)
    pg.fill('#de', dia(25)); pg.dispatch_event('#de', 'change'); pg.fill('#ate', dia(15)); pg.dispatch_event('#ate', 'change'); pg.wait_for_timeout(1500)
    r = pg.inner_text('#resumo')
    checa('1 aplicação' in r and '2 L' in pg.inner_text('#corpo'), f'datas escolhidas (25 a 15 dias atrás): só a de 20 dias ({r!r})')
    pg.screenshot(path='probiotico_pc.png', full_page=True)
    # celular
    cel = b.new_context(reduced_motion='reduce', viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); pc = cel.new_page()
    pc.on('pageerror', lambda e: errs.append(str(e))); pc.route('**/*', rota)
    pc.add_init_script(f"localStorage.setItem('sb-ppvliseblxpsepmeknnl-auth-token', {json.dumps(json.dumps(s))});")
    pc.goto(BASE + '#/relatorio/probiotico'); pc.wait_for_selector('#resumo .racao-total', timeout=40000); pc.wait_for_timeout(1500)
    largo = pc.evaluate('document.documentElement.scrollWidth')
    checa(largo <= 392, f'celular: nada passa da largura da tela ({largo}px)')
    pc.screenshot(path='probiotico_celular.png', full_page=True)
    b.close()
checa(not errs, 'nenhum erro de JavaScript nem requisição para fora do teste' + ('' if not errs else ': ' + ' | '.join(errs[:3])))
print('RESULTADO:', 'TUDO OK' if ok else 'COM FALHAS')
