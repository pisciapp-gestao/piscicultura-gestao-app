# Revisão de 17/12/2026 (correções mais graves), na tela:
#  - administrador fora do suporte: "Sua conta" na Administração com Trocar senha e Sair (PC e celular);
#  - "Ração acabou"/"acaba hoje" só com peixe e ração sendo dada (fazenda nova não fica vermelha à toa);
#    estoque negativo continua vermelho.
import os
_AQUI = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(_AQUI, 'teste_clientes.py'), encoding='utf-8').read()
exec(_src.split('\nwith sync_playwright() as pw:')[0])  # reaproveita o Supabase simulado do teste_clientes
import json

FD, FE, FF = 'aaaaaaaa-0000-4000-8000-0000000000d1', 'aaaaaaaa-0000-4000-8000-0000000000e1', 'aaaaaaaa-0000-4000-8000-0000000000f1'
FG = 'aaaaaaaa-0000-4000-8000-0000000000a7'
FAZENDAS[:] = [
  {'id': FD, 'nome': 'Fazenda Nova Sem Compra', 'criado_em': '2026-12-10T10:00:00Z', 'bloqueada': False, 'dono_nome': 'Davi', 'dono_email': 'd@x.com', 'pessoas': 1, 'tanques': 2, 'ultimo_lancamento': hoje, 'plano': PL('teste', '2027-06-01')},
  {'id': FE, 'nome': 'Sítio Sem Peixe', 'criado_em': '2026-10-10T10:00:00Z', 'bloqueada': False, 'dono_nome': 'Eva', 'dono_email': 'e@x.com', 'pessoas': 1, 'tanques': 2, 'ultimo_lancamento': hoje, 'plano': PL('ativo')},
  {'id': FG, 'nome': 'Fazenda Parou Sem Ração', 'criado_em': '2026-08-10T10:00:00Z', 'bloqueada': False, 'dono_nome': 'Gil', 'dono_email': 'g@x.com', 'pessoas': 1, 'tanques': 2, 'ultimo_lancamento': hoje, 'plano': PL('ativo')},
  {'id': FF, 'nome': 'Fazenda Tratando', 'criado_em': '2026-09-10T10:00:00Z', 'bloqueada': False, 'dono_nome': 'Fábio', 'dono_email': 'f@x.com', 'pessoas': 2, 'tanques': 3, 'ultimo_lancamento': hoje, 'plano': PL('ativo')},
]
base = {'peixes_vivos': 0, 'biomassa_kg': None, 'lotes_sem_biometria': 0, 'racao_hoje_kg': 0, 'mortos_7d': 0, 'oxigenio_mgl': None, 'oxigenio_em': None, 'oxigenio_tanque': None, 'ultima_atividade': ISO(-600)}
ACOMP[:] = [
  dict(base, fazenda_id=FD, lotes_ativos=2, peixes_vivos=5000, racao_7d_kg=0, estoque_kg=0),       # peixe, sem compra nem trato
  dict(base, fazenda_id=FE, lotes_ativos=0, racao_7d_kg=700, estoque_kg=10),                       # trato antigo, sem peixe agora
  dict(base, fazenda_id=FG, lotes_ativos=2, peixes_vivos=4000, racao_7d_kg=0, estoque_kg=0, lotes=[{'racao_kg': 8000}, {'racao_kg': 0}]),  # já tratou, zerou e parou
  dict(base, fazenda_id=FF, lotes_ativos=3, peixes_vivos=9000, racao_7d_kg=700, estoque_kg=0),     # tratando e zerou
]

def avisos(pg, fid): return cartao(pg, fid).inner_text()

with sync_playwright() as pw:
    for vp, onde in (({'width': 1280, 'height': 800}, 'computador'), ({'width': 390, 'height': 844}, 'celular')):
        b, pg, est = abrir(pw, vp, admin=True)
        senhas = []; recusar = {'vez': False}
        def auth_user(route, req):
            if req.method == 'PUT':
                senhas.append(json.loads(req.post_data or '{}').get('password'))
                if recusar['vez']:
                    recusar['vez'] = False
                    return route.fulfill(status=422, content_type='application/json', body=json.dumps({'code': 'same_password', 'msg': 'New password should be different from the old password.'}))
                return route.fulfill(status=200, content_type='application/json', body=json.dumps({'id': U, 'aud': 'authenticated', 'email': 'g@x.com'}))
            return route.fulfill(status=200, content_type='application/json', body=json.dumps({'id': U, 'aud': 'authenticated'}))
        pg.route(SB + '/auth/v1/user*', auth_user)
        pg.goto(BASE + '#/clientes'); pg.wait_for_selector('.cli-card', timeout=20000); pg.wait_for_timeout(400)
        checa('Ração acab' not in avisos(pg, FD) and 'cli-vermelho' not in (cartao(pg, FD).get_attribute('class') or ''), f'{onde}: fazenda nova com peixe mas sem compra nem trato NÃO fica "Ração acabou"')
        checa('Ração acabou' in avisos(pg, FG), f'{onde}: fazenda que já tratou, zerou e parou de tratar continua "Ração acabou"')
        checa('Ração acaba hoje' not in avisos(pg, FE), f'{onde}: fazenda sem peixe NÃO fica "Ração acaba hoje"')
        checa('Ração acabou' in avisos(pg, FF) and 'cli-vermelho' in (cartao(pg, FF).get_attribute('class') or ''), f'{onde}: fazenda tratando com estoque zerado continua vermelha "Ração acabou"')

        pg.goto(BASE + '#/admin'); pg.wait_for_selector('.adm-conta', timeout=15000)
        conta = pg.locator('.adm-conta')
        conta.scroll_into_view_if_needed()
        checa(conta.is_visible() and 'Sua conta' in conta.inner_text() and conta.locator('[data-sair-conta]').is_visible() and conta.locator('[data-trocar-senha]').is_visible(), f'{onde}: Administração tem "Sua conta" com Trocar senha e Sair')
        checa(conta.bounding_box()['y'] < 300, f'{onde}: "Sua conta" fica no alto da página, sem rolar')
        if onde == 'celular': pg.screenshot(path='adm_conta_cel.png')
        # trocar senha: confere regras e salva
        conta.locator('[data-trocar-senha]').click(); d = pg.locator('.dialogo:not(.sai):visible'); d.wait_for()
        checa(d.locator('input[name="a"]').get_attribute('type') == 'password', f'{onde}: senha aparece escondida')
        d.locator('input[name="a"]').fill('abc'); d.locator('input[name="b"]').fill('abc'); d.locator('button[type="submit"]').click(); pg.wait_for_timeout(200)
        checa('8 caracteres' in d.locator('[data-erro]').inner_text() and not senhas, f'{onde}: senha curta não salva')
        d.locator('input[name="a"]').fill('tilapia2027'); d.locator('input[name="b"]').fill('tilapia2028'); d.locator('button[type="submit"]').click(); pg.wait_for_timeout(200)
        checa('diferentes' in d.locator('[data-erro]').inner_text() and not senhas, f'{onde}: senhas diferentes não salvam')
        d.locator('input[name="b"]').fill('tilapia2027')
        recusar['vez'] = True; d.locator('button[type="submit"]').click()
        d2 = pg.locator('.dialogo:not(.sai):visible'); pg.wait_for_function("() => [...document.querySelectorAll('.dialogo:not(.sai)')].some(x => x.innerText.includes('diferente da atual'))", timeout=5000)
        checa('Trocar senha' in d2.inner_text() and 'different' not in d2.inner_text(), f'{onde}: erro do servidor volta a janela aberta com o motivo em português')
        d2.locator('input[name="a"]').fill('tilapia2027'); d2.locator('input[name="b"]').fill('tilapia2027'); d2.locator('button[type="submit"]').click()
        pg.wait_for_function("() => (document.getElementById('toast') || {}).innerText.includes('Senha trocada')", timeout=5000)
        checa(senhas == ['tilapia2027', 'tilapia2027'], f'{onde}: troca a senha e avisa "Senha trocada"')
        # sair
        pg.locator('.adm-conta [data-sair-conta]').click(); pg.wait_for_timeout(300)
        checa(pg.locator('.dialogo:visible [data-ok]').count() == 1 and pg.locator('#f-login').count() == 0, f'{onde}: Sair pede confirmação antes de sair')
        pg.locator('.dialogo:visible [data-ok]').click()
        pg.wait_for_selector('#f-login', timeout=10000)
        checa(pg.locator('#f-login').is_visible(), f'{onde}: Sair volta para a tela de entrar')
        checa(not est['erros'], f'{onde}: sem erro de JavaScript {est["erros"][:1]}')
        b.close()

    # quem está em suporte (tem a tela Fazenda) não vê o cartão — e quem não é administrador não chega na Administração
    b, pg, est = abrir(pw, {'width': 1280, 'height': 800}, admin=False)
    pg.goto(BASE + '#/admin'); pg.wait_for_timeout(1500)
    checa(pg.locator('.adm-conta').count() == 0, 'quem não é administrador não vê "Sua conta" da Administração')
    b.close()

print('\nRESULTADO: TUDO OK' if ok else '\nRESULTADO: COM FALHAS')
raise SystemExit(0 if ok else 1)
