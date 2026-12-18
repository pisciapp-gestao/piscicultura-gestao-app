# Tocar no próprio nome para trocar (sql/44): dono, gerente, funcionário e administrador; computador e celular;
# tela Fazenda; sem internet; nome curto; sem o sql/44 (só o dono consegue, os outros recebem aviso claro).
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
PC, CEL = {'width': 1280, 'height': 800}, {'width': 390, 'height': 844}
ok = True
def checa(c, m):
    global ok
    print(('OK   ' if c else 'FALHA ') + m); ok = ok and c

def abrir(pw, vp, papel='funcionario', admin=False, sql44=True, nome='Zé Funcionário'):
    b = pw.chromium.launch(**LANCAR); pg = b.new_page(reduced_motion='reduce', viewport=vp)
    est = {'rpc': [], 'erros': [], 'nome': nome, 'patch': []}
    pg.on('pageerror', lambda e: est['erros'].append(str(e)))
    def rota(route, req):
        u = req.url
        if not u.startswith(SB):
            if u.startswith(BASE) or 'cdn' in u or 'jsdelivr' in u or 'unpkg' in u or 'fonts.g' in u: return route.continue_()
            return route.abort()
        path = urlparse(u).path; obj = 'object' in (req.headers.get('accept') or '')
        js = lambda o, st=200: route.fulfill(status=st, content_type='application/json', body=json.dumps(o))
        if '/rpc/' in path:
            fn = path.split('/')[-1]; corpo = json.loads(req.post_data or '{}'); est['rpc'].append((fn, corpo))
            if fn == 'eh_admin': return js(admin)
            if fn == 'mudar_meu_nome':
                if not sql44: return js({'code': 'PGRST202', 'message': 'Could not find the function public.mudar_meu_nome'}, 404)
                est['nome'] = ' '.join(corpo['p_nome'].split()); return js(est['nome'])
            if fn == 'admin_config': return js({'modo_piloto': False})
            if fn == 'saldo_racao': return js([{'saldo_kg': 0, 'consumo_7d_kg': 0}])
            return js(None if fn in ('plano_atual', 'meu_suporte') else [])
        tab = path.split('/')[-1]
        if tab == 'usuarios' and req.method == 'PATCH':
            est['patch'].append(req.post_data)
            if papel != 'dono': return js([])  # a política do banco só deixa o dono
            est['nome'] = json.loads(req.post_data)['nome']; return js([{'id': U}])
        perfil = {'id': U, 'nome': est['nome'], 'papel': papel, 'fazenda_id': F, 'ativo': True, 'fazendas': {'nome': 'Fazenda Suvaco de Cobra'}}
        if tab == 'usuarios': return js(perfil if obj else [perfil])
        if tab == 'fazendas': return js({'kg_saco': 25} if obj else [{'kg_saco': 25}])
        return js([])
    pg.route('**/*', rota)
    s = {'access_token': 'x', 'refresh_token': 'y', 'token_type': 'bearer', 'expires_in': 2592000, 'expires_at': int(time.time()) + 2592000, 'user': {'id': U, 'aud': 'authenticated'}}
    pg.add_init_script(f"localStorage.setItem('sb-ppvliseblxpsepmeknnl-auth-token', {json.dumps(json.dumps(s))});")
    pg.goto(BASE + ('#/clientes' if admin else '#/'))
    try: pg.wait_for_selector('[data-meu-nome]:visible', timeout=15000)
    except Exception:
        pg.screenshot(path='meu_nome_falha_abrir.png'); print('ABRIR FALHOU', vp, papel, admin, pg.url, est['erros'][:2], pg.evaluate("document.body.innerText.slice(0,300)")); raise
    return b, pg, est

def trocar(pg, novo, quem=None):
    (quem or pg.locator('[data-meu-nome]:visible').first).click()
    d = pg.locator('.dialogo:not(.sai):visible'); d.wait_for(timeout=5000)
    campo = d.locator('input[name="nome"]'); campo.fill(novo)
    d.locator('button[type="submit"]').click()
    return d

def nome_mostrado(pg): return pg.locator('[data-meu-nome]:visible').first.inner_text()

with sync_playwright() as pw:
    for vp, onde in ((PC, 'computador'), (CEL, 'celular')):
        for papel, admin, antes, depois in (('funcionario', False, 'Zé Funcionário', 'José da Silva'), ('gerente', False, 'Victor', 'Victor Hugo'),
                                            ('dono', False, 'Rai', 'Raimundo'), ('dono', True, 'Gomes', 'Hugo Gomes')):
            quem = 'administrador' if admin else papel
            b, pg, est = abrir(pw, vp, papel, admin, nome=antes)
            checa(antes in nome_mostrado(pg), f'{onde}/{quem}: o nome aparece e é tocável')
            d = trocar(pg, '  ' + depois.replace(' ', '   ') + ' ')
            pg.wait_for_function(f"() => [...document.querySelectorAll('[data-meu-nome]')].some(e => e.offsetParent && e.innerText.includes({json.dumps(depois)}))", timeout=5000)
            checa(('mudar_meu_nome', {'p_nome': depois}) in est['rpc'], f'{onde}/{quem}: salva pela função do banco (sql/44), sem espaços sobrando')
            checa(depois in nome_mostrado(pg) and 'Nome atualizado' in pg.locator('#toast').inner_text(), f'{onde}/{quem}: nome novo aparece na hora com aviso "Nome atualizado"')
            pg.reload(); pg.wait_for_selector('[data-meu-nome]:visible', timeout=15000)
            checa(depois in nome_mostrado(pg), f'{onde}/{quem}: continua depois de recarregar')
            if vp is PC and not admin and papel == 'funcionario':
                pg.screenshot(path='meu_nome_pc.png')
            if vp is CEL and papel == 'funcionario':
                pg.locator('[data-meu-nome]:visible').first.click(); pg.locator('.dialogo:not(.sai):visible').wait_for()
                pg.screenshot(path='meu_nome_cel_dialogo.png'); pg.keyboard.press('Escape'); time.sleep(.3)
            checa(not est['erros'], f'{onde}/{quem}: sem erro de JavaScript {est["erros"][:1]}')
            b.close()

    # tela Fazenda: o cartão do perfil também troca
    b, pg, est = abrir(pw, CEL, 'gerente', nome='Victor')
    pg.goto(BASE + '#/mais'); pg.wait_for_selector('.card .perfil-toque')
    checa('Toque para trocar o nome' in pg.locator('.card .perfil-toque').inner_text(), 'Fazenda: o cartão diz "Toque para trocar o nome"')
    trocar(pg, 'Victor Gerente', pg.locator('.card .perfil-toque'))
    pg.wait_for_function("() => document.querySelector('.card .perfil-toque') && document.querySelector('.card .perfil-toque').innerText.includes('Victor Gerente')", timeout=5000)
    checa(True, 'Fazenda: trocou pelo cartão e a tela mostra o nome novo')
    # nome curto: não salva
    n = len(est['rpc'])
    pg.locator('.card .perfil-toque').click(); d = pg.locator('.dialogo:not(.sai):visible'); d.wait_for()
    d.locator('input[name="nome"]').fill(' V '); d.locator('button[type="submit"]').click(); time.sleep(.3)
    checa(d.locator('[data-erro]').is_visible() and '2 letras' in d.locator('[data-erro]').inner_text() and not any(f == 'mudar_meu_nome' for f, _ in est['rpc'][n:]), 'nome curto: avisa e não salva')
    checa(d.locator('input[name="nome"]').get_attribute('maxlength') == '80', 'campo limita a 80 letras')
    d.locator('[data-cancelar]').click(); time.sleep(.3)
    # sem internet
    pg.context.set_offline(True); pg.evaluate("window.dispatchEvent(new Event('offline'))"); time.sleep(.3)
    pg.locator('.card .perfil-toque').click(); time.sleep(.4)
    checa(not pg.locator('.dialogo:not(.sai):visible').count() and 'internet' in pg.locator('#toast').inner_text(), 'sem internet: avisa que precisa de internet e não abre')
    pg.context.set_offline(False)
    checa(not est['erros'], f'Fazenda: sem erro de JavaScript {est["erros"][:1]}')
    b.close()

    # trocar o nome no meio de um preenchimento não apaga o que foi digitado (revisão dos agentes, 17/12)
    b, pg, est = abrir(pw, PC, 'gerente', nome='Victor')
    pg.goto(BASE + '#/tanques'); pg.wait_for_timeout(800)
    pg.evaluate("() => { const i = document.createElement('input'); i.id = 'rascunho-teste'; i.value = 'meio do lançamento'; document.getElementById('view').appendChild(i); }")
    trocar(pg, 'Victor Hugo')
    pg.wait_for_function("() => [...document.querySelectorAll('[data-meu-nome]')].some(e => e.offsetParent && e.innerText.includes('Victor Hugo'))", timeout=5000)
    checa(pg.locator('#rascunho-teste').count() == 1 and pg.locator('#rascunho-teste').input_value() == 'meio do lançamento', 'trocar o nome não redesenha a tela: o que estava digitado continua')
    b.close()
    # nome comprido no celular: corta com "…" e o lápis continua visível
    longo = 'Maria Aparecida dos Santos Albuquerque Maria Aparecida dos Santos Albuquerq'
    b, pg, est = abrir(pw, CEL, 'funcionario', nome=longo)
    caixa = pg.locator('.topo [data-meu-nome]').bounding_box(); lap = pg.locator('.topo [data-meu-nome] svg').bounding_box()
    checa(caixa and lap and caixa['x'] + caixa['width'] <= CEL['width'] and lap['x'] + lap['width'] <= CEL['width'], f'celular: nome de 80 letras cabe no topo e o lápis aparece ({caixa})')
    checa(caixa and caixa['height'] >= 36, f'celular: área de toque do nome tem altura boa para o dedo ({caixa and round(caixa["height"])} px)')
    # toque duplo rápido no nome: a janela fica aberta
    pg.locator('.topo [data-meu-nome]').dblclick(); pg.wait_for_timeout(500)
    checa(pg.locator('.dialogo:not(.sai):visible').count() == 1, 'toque duplo no nome: a janela "Seu nome" continua aberta')
    b.close()

    # banco ainda sem o sql/44
    b, pg, est = abrir(pw, PC, 'dono', sql44=False, nome='Rai')
    trocar(pg, 'Raimundo')
    pg.wait_for_function("() => [...document.querySelectorAll('[data-meu-nome]')].some(e => e.offsetParent && e.innerText.includes('Raimundo'))", timeout=5000)
    checa(len(est['patch']) == 1, 'sem o sql/44: o dono ainda troca (direto na tabela, como antes)')
    b.close()
    b, pg, est = abrir(pw, PC, 'funcionario', sql44=False, nome='Zé')
    d = trocar(pg, 'José')
    try: pg.wait_for_function("() => (document.getElementById('toast') || {}).innerText.includes('sql/44')", timeout=5000)
    except Exception: pass
    checa('sql/44' in pg.locator('#toast').inner_text() and 'Zé' in nome_mostrado(pg), 'sem o sql/44: o funcionário recebe aviso claro e o nome não muda')
    checa(not est['erros'], f'sem sql/44: sem erro de JavaScript {est["erros"][:1]}')
    b.close()

    # nome com símbolos não vira HTML
    b, pg, est = abrir(pw, PC, 'funcionario', nome='Zé')
    trocar(pg, '<img src=x onerror=alert(1)>')
    pg.wait_for_function("() => [...document.querySelectorAll('[data-meu-nome]')].some(e => e.offsetParent && e.innerText.includes('<img'))", timeout=5000)
    checa(pg.locator('.lateral img[src="x"]').count() == 0, 'nome com HTML aparece como texto (não executa)')
    b.close()

print('\nRESULTADO: TUDO OK' if ok else '\nRESULTADO: COM FALHAS')
raise SystemExit(0 if ok else 1)
