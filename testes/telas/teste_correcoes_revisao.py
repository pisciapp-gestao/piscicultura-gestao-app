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
FAZENDAS[:] = [
  {'id': FD, 'nome': 'Fazenda Nova Sem Compra', 'criado_em': '2026-12-10T10:00:00Z', 'bloqueada': False, 'dono_nome': 'Davi', 'dono_email': 'd@x.com', 'pessoas': 1, 'tanques': 2, 'ultimo_lancamento': hoje, 'plano': PL('teste', '2027-06-01')},
  {'id': FE, 'nome': 'Sítio Sem Peixe', 'criado_em': '2026-10-10T10:00:00Z', 'bloqueada': False, 'dono_nome': 'Eva', 'dono_email': 'e@x.com', 'pessoas': 1, 'tanques': 2, 'ultimo_lancamento': hoje, 'plano': PL('ativo')},
  {'id': FF, 'nome': 'Fazenda Tratando', 'criado_em': '2026-09-10T10:00:00Z', 'bloqueada': False, 'dono_nome': 'Fábio', 'dono_email': 'f@x.com', 'pessoas': 2, 'tanques': 3, 'ultimo_lancamento': hoje, 'plano': PL('ativo')},
]
base = {'peixes_vivos': 0, 'biomassa_kg': None, 'lotes_sem_biometria': 0, 'racao_hoje_kg': 0, 'mortos_7d': 0, 'oxigenio_mgl': None, 'oxigenio_em': None, 'oxigenio_tanque': None, 'ultima_atividade': ISO(-600)}
ACOMP[:] = [
  dict(base, fazenda_id=FD, lotes_ativos=2, peixes_vivos=5000, racao_7d_kg=0, estoque_kg=0),       # peixe, sem compra nem trato
  dict(base, fazenda_id=FE, lotes_ativos=0, racao_7d_kg=700, estoque_kg=10),                       # trato antigo, sem peixe agora
  dict(base, fazenda_id=FF, lotes_ativos=3, peixes_vivos=9000, racao_7d_kg=700, estoque_kg=0),     # tratando e zerou
]

def avisos(pg, fid): return cartao(pg, fid).inner_text()

with sync_playwright() as pw:
    for vp, onde in (({'width': 1280, 'height': 800}, 'computador'), ({'width': 390, 'height': 844}, 'celular')):
        b, pg, est = abrir(pw, vp, admin=True)
        senhas = []
        def auth_user(route, req):
            if req.method == 'PUT':
                senhas.append(json.loads(req.post_data or '{}').get('password'))
                return route.fulfill(status=200, content_type='application/json', body=json.dumps({'id': U, 'aud': 'authenticated', 'email': 'g@x.com'}))
            return route.fulfill(status=200, content_type='application/json', body=json.dumps({'id': U, 'aud': 'authenticated'}))
        pg.route(SB + '/auth/v1/user*', auth_user)
        pg.goto(BASE + '#/clientes'); pg.wait_for_selector('.cli-card', timeout=20000); pg.wait_for_timeout(400)
        checa('Ração acab' not in avisos(pg, FD) and 'cli-vermelho' not in (cartao(pg, FD).get_attribute('class') or ''), f'{onde}: fazenda nova com peixe mas sem compra nem trato NÃO fica "Ração acabou"')
        checa('Ração acaba hoje' not in avisos(pg, FE), f'{onde}: fazenda sem peixe NÃO fica "Ração acaba hoje"')
        checa('Ração acabou' in avisos(pg, FF) and 'cli-vermelho' in (cartao(pg, FF).get_attribute('class') or ''), f'{onde}: fazenda tratando com estoque zerado continua vermelha "Ração acabou"')

        pg.goto(BASE + '#/admin'); pg.wait_for_selector('.adm-conta', timeout=15000)
        conta = pg.locator('.adm-conta')
        conta.scroll_into_view_if_needed()
        checa(conta.is_visible() and 'Sua conta' in conta.inner_text() and conta.locator('[data-sair-conta]').is_visible() and conta.locator('[data-trocar-senha]').is_visible(), f'{onde}: Administração tem "Sua conta" com Trocar senha e Sair')
        if onde == 'celular': pg.screenshot(path='adm_conta_cel.png')
        # trocar senha: confere regras e salva
        conta.locator('[data-trocar-senha]').click(); d = pg.locator('.dialogo:not(.sai):visible'); d.wait_for()
        checa(d.locator('input[name="a"]').get_attribute('type') == 'password', f'{onde}: senha aparece escondida')
        d.locator('input[name="a"]').fill('abc'); d.locator('input[name="b"]').fill('abc'); d.locator('button[type="submit"]').click(); pg.wait_for_timeout(200)
        checa('8 caracteres' in d.locator('[data-erro]').inner_text() and not senhas, f'{onde}: senha curta não salva')
        d.locator('input[name="a"]').fill('tilapia2027'); d.locator('input[name="b"]').fill('tilapia2028'); d.locator('button[type="submit"]').click(); pg.wait_for_timeout(200)
        checa('diferentes' in d.locator('[data-erro]').inner_text() and not senhas, f'{onde}: senhas diferentes não salvam')
        d.locator('input[name="b"]').fill('tilapia2027'); d.locator('button[type="submit"]').click()
        pg.wait_for_function("() => (document.getElementById('toast') || {}).innerText.includes('Senha trocada')", timeout=5000)
        checa(senhas == ['tilapia2027'], f'{onde}: troca a senha e avisa "Senha trocada"')
        # sair
        pg.locator('.adm-conta [data-sair-conta]').click()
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
