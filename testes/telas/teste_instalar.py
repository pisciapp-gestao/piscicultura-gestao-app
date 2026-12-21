# Pop-up "Coloque o PisciApp na tela": Android/PC (botão Instalar, 1 toque), iPhone Safari e Chrome (mostra o caminho),
# "Agora não" adia 3 dias, já instalado não aparece, não aparece antes de entrar, e botão "Instalar agora" na tela Fazenda.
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
AND = 'Mozilla/5.0 (Linux; Android 14; SM-A155M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
IOSC = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1'
PCUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
FAKE = "window.__fakeBIP=(o='accepted')=>{const e=new Event('beforeinstallprompt',{cancelable:true});e.prompt=()=>{window.__prompted=1;return Promise.resolve()};e.userChoice=Promise.resolve({outcome:o});dispatchEvent(e)};"
STANDALONE = "const _mm=window.matchMedia.bind(window);window.matchMedia=q=>/display-mode:\\s*standalone/.test(q)?{matches:true,media:q,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}}:_mm(q);"
ok = True
def checa(c, m):
    global ok
    print(('OK   ' if c else 'FALHA ') + m); ok = ok and c

def abrir(pw, ua, vp, extra='', logado=True):
    b = pw.chromium.launch(**LANCAR)
    ctx = b.new_context(viewport=vp, user_agent=ua, is_mobile=vp['width'] < 700, has_touch=vp['width'] < 700, reduced_motion='reduce')
    pg = ctx.new_page(); erros = []
    pg.on('pageerror', lambda e: erros.append(str(e)))
    def rota(route, req):
        u = req.url
        if not u.startswith(SB):
            if u.startswith(BASE) or 'cdn' in u or 'jsdelivr' in u or 'unpkg' in u or 'fonts.g' in u: return route.continue_()
            return route.abort()
        path = urlparse(u).path; obj = 'object' in (req.headers.get('accept') or '')
        js = lambda o, st=200: route.fulfill(status=st, content_type='application/json', body=json.dumps(o))
        if '/rpc/' in path:
            fn = path.split('/')[-1]
            if fn == 'eh_admin': return js(False)
            if fn == 'admin_config': return js({'modo_piloto': False})
            if fn == 'saldo_racao': return js([{'saldo_kg': 0, 'consumo_7d_kg': 0}])
            return js(None if fn in ('plano_atual', 'meu_suporte') else [])
        tab = path.split('/')[-1]
        perfil = {'id': U, 'nome': 'Rai', 'papel': 'dono', 'fazenda_id': F, 'ativo': True, 'fazendas': {'nome': 'Fazenda Teste'}}
        if tab == 'usuarios': return js(perfil if obj else [perfil])
        if tab == 'fazendas': return js({'kg_saco': 25} if obj else [{'kg_saco': 25}])
        return js([])
    pg.route('**/*', rota)
    pg.add_init_script(FAKE + extra)
    if logado:
        s = {'access_token': 'x', 'refresh_token': 'y', 'token_type': 'bearer', 'expires_in': 2592000, 'expires_at': int(time.time()) + 2592000, 'user': {'id': U, 'aud': 'authenticated', 'user_metadata': {'termos_versao': 'qualquer'}}}
        pg.add_init_script(f"localStorage.setItem('sb-ppvliseblxpsepmeknnl-auth-token', {json.dumps(json.dumps(s))});")
    pg.goto(BASE + '#/')
    if logado: pg.wait_for_selector('[data-meu-nome]:visible', timeout=20000)
    return b, pg, erros

def oferece(pg, fake=True):
    if fake: pg.evaluate('__fakeBIP()')
    pg.evaluate('__oferecerInstalar()'); pg.wait_for_timeout(500)

CEL, PC = {'width': 390, 'height': 844}, {'width': 1366, 'height': 800}
with sync_playwright() as pw:
    # antes de entrar: nada
    b, pg, err = abrir(pw, AND, CEL, logado=False)
    pg.wait_for_timeout(1500); pg.evaluate('__fakeBIP()'); pg.wait_for_timeout(9000)
    checa(pg.locator('#pop-instalar').count() == 0, 'tela de entrar: pop-up não aparece')
    b.close()
    # Android: instala em 1 toque
    b, pg, err = abrir(pw, AND, CEL)
    oferece(pg)
    checa(pg.locator('#pop-instalar').is_visible() and 'tela do seu celular' in pg.locator('#pop-instalar').inner_text(), 'Android: pop-up "Coloque o PisciApp na tela do seu celular"')
    checa(pg.locator('#pop-instalar .at').inner_text() == 'Instalar agora', 'Android: botão Instalar agora')
    pg.screenshot(path='instalar_android.png')
    pg.click('#pop-instalar .at'); pg.wait_for_timeout(600)
    checa(pg.evaluate('window.__prompted') == 1, 'Android: abre a instalação do Chrome')
    checa(pg.locator('#pop-instalar').count() == 0, 'Android: some depois de instalar')
    oferece(pg); checa(pg.locator('#pop-instalar').count() == 0, 'Android: instalado não pergunta de novo')
    checa(not err, 'Android: nenhum erro de JavaScript'); b.close()
    # "Agora não" e botão na tela Fazenda
    b, pg, err = abrir(pw, AND, CEL)
    oferece(pg); pg.click('#pop-instalar .dp'); pg.wait_for_timeout(300)
    checa(pg.locator('#pop-instalar').count() == 0, '"Agora não" fecha')
    oferece(pg); checa(pg.locator('#pop-instalar').count() == 0, '"Agora não" não insiste logo em seguida')
    dias = pg.evaluate("(+localStorage.getItem('pisci.instalarDepois') - Date.now()) / 864e5")
    checa(2.9 < dias < 3.1, '"Agora não" volta em 3 dias')
    pg.evaluate('__fakeBIP()'); pg.goto(BASE + '#/mais'); pg.wait_for_timeout(1500)
    pg.evaluate("[...document.querySelectorAll('details')].forEach(d => { if (d.innerText.includes('Como instalar')) d.open = true })")
    checa(pg.locator('#b-instalar').count() == 1, 'Fazenda: "Como instalar" tem botão Instalar agora')
    if pg.locator('#b-instalar').count():
        pg.locator('#b-instalar').scroll_into_view_if_needed(); pg.click('#b-instalar'); pg.wait_for_timeout(400)
        checa(pg.locator('#pop-instalar').is_visible() and pg.locator('#pop-instalar .dp').inner_text() == 'Fechar', 'Fazenda: botão abre o pop-up (com Fechar)')
        pg.click('#pop-instalar .at'); pg.wait_for_timeout(600)
        checa(pg.locator('#b-instalar').count() == 0, 'Fazenda: depois de instalar o botão some')
    checa(not err, '"Agora não": nenhum erro de JavaScript'); b.close()
    # janela aberta / tela de "salvando": espera, não cobre
    b, pg, err = abrir(pw, AND, CEL)
    pg.evaluate("const d=document.createElement('div');d.className='dialogo';d.id='dlg-teste';d.innerHTML='<div class=dialogo-caixa>x</div>';document.body.appendChild(d)")
    oferece(pg); checa(pg.locator('#pop-instalar').count() == 0, 'janela aberta: pop-up espera')
    pg.evaluate("document.getElementById('dlg-teste').remove();const o=document.createElement('div');o.className='ocupado';o.id='oc-teste';document.body.appendChild(o)")
    pg.evaluate('__oferecerInstalar()'); pg.wait_for_timeout(300)
    checa(pg.locator('#pop-instalar').count() == 0, '"salvando" na tela: pop-up espera')
    pg.evaluate("document.getElementById('oc-teste').remove()"); pg.evaluate('__oferecerInstalar()'); pg.wait_for_timeout(400)
    checa(pg.locator('#pop-instalar').is_visible(), 'tela livre: pop-up aparece')
    # teclado / leitor de tela
    checa(pg.evaluate("document.activeElement && document.activeElement.classList.contains('at')"), 'foco vai para "Instalar agora"')
    checa(pg.evaluate("(()=>{const d=document.getElementById('pop-instalar');const t=document.getElementById(d.getAttribute('aria-labelledby'));return !!t && t.textContent.includes('PisciApp')})()"), 'pop-up tem título para leitor de tela')
    pg.keyboard.press('Tab'); pg.keyboard.press('Tab'); pg.keyboard.press('Tab')
    checa(pg.evaluate("!!document.activeElement.closest('#pop-instalar')"), 'Tab não sai do pop-up')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    checa(pg.locator('#pop-instalar').count() == 0, 'Esc fecha')
    checa(not err, 'teclado: nenhum erro de JavaScript'); b.close()
    # recusou a janela do Chrome: botão do Fazenda ensina pelo menu
    b, pg, err = abrir(pw, AND, CEL)
    pg.evaluate("__fakeBIP('dismissed')"); pg.evaluate('__oferecerInstalar()'); pg.wait_for_timeout(400)
    pg.click('#pop-instalar .at'); pg.wait_for_timeout(500)
    checa(pg.locator('#pop-instalar').count() == 0, 'recusou no Chrome: pop-up fecha')
    pg.goto(BASE + '#/mais'); pg.wait_for_timeout(1500)
    pg.evaluate("[...document.querySelectorAll('details')].forEach(d => { if (d.innerText.includes('Como instalar')) d.open = true })")
    checa(pg.locator('#b-instalar').count() == 1, 'recusou: Fazenda ainda tem o botão')
    if pg.locator('#b-instalar').count():
        pg.locator('#b-instalar').scroll_into_view_if_needed(); pg.click('#b-instalar'); pg.wait_for_timeout(400)
        t = pg.locator('#pop-instalar').inner_text() if pg.locator('#pop-instalar').count() else ''
        checa('3 pontinhos' in t and 'Instalar app' in t, 'recusou: mostra o caminho pelo menu ⋮')
        pg.screenshot(path='instalar_android_menu.png')
    checa(not err, 'recusou: nenhum erro de JavaScript'); b.close()
    # iPhone (Safari e Chrome): mostra o caminho
    for ua, nome, onde in ((IOS, 'iPhone Safari', 'embaixo'), (IOSC, 'iPhone Chrome', 'ao lado do endereço')):
        b, pg, err = abrir(pw, ua, CEL)
        oferece(pg, fake=False)
        t = pg.locator('#pop-instalar').inner_text() if pg.locator('#pop-instalar').count() else ''
        checa('Compartilhar' in t and 'Adicionar à Tela de Início' in t, f'{nome}: mostra Compartilhar › Adicionar à Tela de Início')
        checa(onde in t, f'{nome}: diz onde fica o Compartilhar')
        pg.screenshot(path=f'instalar_{nome.replace(" ", "_")}.png')
        checa(pg.locator('#pop-instalar button').count() == 1, f'{nome}: um botão só ("Entendi")')
        pg.click('#pop-instalar .at'); pg.wait_for_timeout(300)
        checa(pg.locator('#pop-instalar').count() == 0, f'{nome}: "Entendi" fecha')
        checa(not err, f'{nome}: nenhum erro de JavaScript'); b.close()
    # aberto pelo ícone (instalado)
    b, pg, err = abrir(pw, AND, CEL, extra=STANDALONE)
    oferece(pg); checa(pg.locator('#pop-instalar').count() == 0, 'instalado (aberto pelo ícone): sem pop-up')
    pg.goto(BASE + '#/mais'); pg.wait_for_timeout(1200)
    checa(pg.locator('#b-instalar').count() == 0, 'instalado: Fazenda sem botão Instalar'); b.close()
    # computador
    b, pg, err = abrir(pw, PCUA, PC)
    oferece(pg)
    checa('computador' in (pg.locator('#pop-instalar').inner_text() if pg.locator('#pop-instalar').count() else ''), 'PC: "no seu computador"')
    pg.screenshot(path='instalar_pc.png'); checa(not err, 'PC: nenhum erro de JavaScript'); b.close()
print('RESULTADO:', 'TUDO OK' if ok else 'COM PROBLEMAS')
