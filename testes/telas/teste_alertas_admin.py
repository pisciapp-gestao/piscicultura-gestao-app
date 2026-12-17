# Erros do app e alertas novos do administrador (sql/46), com o Supabase SIMULADO:
# 1) erro no celular de um cliente vai para o banco (uma vez, sem repetir, sem internet não manda, no máximo 10);
# 2) o administrador vê: erros em 24 h, lotes sem pesar, estoque sem contar, fazenda sem lote, teste acabando em 7 dias,
#    e a lista "Erros no app"; 3) sem o sql/46 a tela continua funcionando.
import os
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
FA, FB, FC = 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000003'
ok = True
def checa(c, m):
    global ok
    print(('OK   ' if c else 'FALHA ') + m); ok = ok and c

hoje = datetime.date.today()
D = lambda n: (hoje + datetime.timedelta(days=n)).isoformat()
ISO = lambda s: time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + s))
PL = lambda e, ate='2027-06-01': {'estado': e, 'valido_ate': ate, 'em_uso': 2, 'limite': 10}
FAZENDAS = [
  {'id': FA, 'nome': 'Fazenda São Carlos', 'criado_em': ISO(-90 * 86400), 'bloqueada': False, 'dono_nome': 'Paulo', 'dono_email': 'p@x.com', 'pessoas': 3, 'tanques': 4, 'ultimo_lancamento': D(0), 'plano': PL('ativo')},
  {'id': FB, 'nome': 'Sítio Novo', 'criado_em': ISO(-5 * 86400), 'bloqueada': False, 'dono_nome': 'Ana', 'dono_email': 'a@x.com', 'pessoas': 1, 'tanques': 0, 'ultimo_lancamento': None, 'plano': PL('teste', D(6))},
  {'id': FC, 'nome': 'Fazenda Lua', 'criado_em': ISO(-60 * 86400), 'bloqueada': False, 'dono_nome': 'Beto', 'dono_email': 'b@x.com', 'pessoas': 2, 'tanques': 2, 'ultimo_lancamento': D(0), 'plano': PL('ativo')},
]
LOTE = lambda ent, bio: {'especie': 'Tambaqui', 'tipo': 'engorda', 'ativo': True, 'data_entrada': ent, 'quantidade_inicial': 1000, 'peso_inicial_kg': 50, 'mortos': 0, 'despescados': 0, 'transferidos': 0, 'ultimo_peso_medio_kg': 0.5 if bio else None, 'ultima_biometria': bio, 'racao_kg': 100, 'racao_ate_bio_kg': 50 if bio else None, 'racao_desde_bio_kg': 50 if bio else None, 'primeira_racao': ent}
BASEA = {'peixes_vivos': 1000, 'biomassa_kg': 500, 'lotes_sem_biometria': 0, 'racao_hoje_kg': 25, 'racao_7d_kg': 175, 'mortos_7d': 0, 'estoque_kg': 5000, 'oxigenio_mgl': 6, 'oxigenio_em': D(0), 'oxigenio_tanque': 'T1', 'ultima_atividade': ISO(-600)}
ACOMP = [
  {**BASEA, 'fazenda_id': FA, 'lotes_ativos': 3, 'lotes': [LOTE(D(-100), None), LOTE(D(-80), D(-45)), LOTE(D(-60), D(-10))]},
  {**BASEA, 'fazenda_id': FB, 'lotes_ativos': 0, 'peixes_vivos': 0, 'biomassa_kg': None, 'racao_hoje_kg': 0, 'racao_7d_kg': 0, 'estoque_kg': 0, 'lotes': [], 'ultima_atividade': None},
  {**BASEA, 'fazenda_id': FC, 'lotes_ativos': 1, 'lotes': [LOTE(D(-20), None)]},
]
SINAIS = [{'fazenda_id': FA, 'ultima_contagem': None, 'erros_24h': 4}, {'fazenda_id': FB, 'ultima_contagem': None, 'erros_24h': 0}, {'fazenda_id': FC, 'ultima_contagem': D(-5), 'erros_24h': 0}]
ERROS = [{'id': i, 'criado_em': ISO(-i * 3600), 'fazenda_id': FA, 'fazenda': 'Fazenda São Carlos', 'pessoa': 'Zé', 'mensagem': f"TypeError: Cannot read properties of undefined (reading 'kg') #{i}", 'onde': 'lancar.js:12:5', 'rota': '#/lancar', 'versao': 'v151', 'navegador': 'Chrome'} for i in range(1, 5)]

def abrir(pw, admin=True, sql46=True):
    b = pw.chromium.launch(**LANCAR); pg = b.new_page(reduced_motion='reduce', viewport={'width': 390, 'height': 844})
    est = {'rpc': [], 'erros': []}
    pg.on('pageerror', lambda e: est['erros'].append(str(e)))
    def rota(route, req):
        u = req.url
        if not u.startswith(SB):
            if u.startswith(BASE): return route.continue_()
            return route.abort()
        path = urlparse(u).path; obj = 'object' in (req.headers.get('accept') or '')
        js = lambda o, st=200: route.fulfill(status=st, content_type='application/json', body=json.dumps(o))
        if '/rpc/' in path:
            fn = path.split('/')[-1]; corpo = json.loads(req.post_data or '{}'); est['rpc'].append((fn, corpo))
            sem = lambda: js({'code': 'PGRST202', 'message': f'Could not find the function public.{fn}'}, 404)
            if fn == 'eh_admin': return js(admin)
            if fn == 'meu_suporte': return js(None)
            if fn == 'admin_fazendas': return js(FAZENDAS)
            if fn == 'admin_acompanhamento': return js(ACOMP)
            if fn == 'admin_sinais': return js(SINAIS) if sql46 else sem()
            if fn == 'admin_erros': return js(ERROS) if sql46 else sem()
            if fn == 'registrar_erro': return js(None) if sql46 else sem()
            if fn == 'admin_config': return js({'modo_piloto': False})
            if fn.startswith('admin_'): return js([])
            if fn == 'saldo_racao': return js([{'saldo_kg': 500, 'consumo_7d_kg': 70}])
            return js({'estado': 'ativo', 'valido_ate': '2027-06-01', 'em_uso': 1, 'limite': 5} if fn == 'plano_atual' else [])
        tab = path.split('/')[-1]
        perfil = {'id': U, 'nome': 'Hugo' if admin else 'Zé', 'papel': 'dono' if admin else 'funcionario', 'fazenda_id': F, 'ativo': True, 'fazendas': {'nome': 'Fazenda X'}}
        if tab == 'usuarios': return js(perfil if obj else [perfil])
        if tab == 'fazendas': return js({'kg_saco': 25} if obj else [{'kg_saco': 25}])
        return js(None if obj else [])
    pg.route('**/*', rota)
    s = {'access_token': 'x', 'refresh_token': 'y', 'token_type': 'bearer', 'expires_in': 2592000, 'expires_at': int(time.time()) + 2592000, 'user': {'id': U, 'aud': 'authenticated'}}
    pg.add_init_script(f"localStorage.setItem('sb-ppvliseblxpsepmeknnl-auth-token', {json.dumps(json.dumps(s))});")
    return b, pg, est

cartao = lambda pg, fid: pg.locator(f'.cli-card[data-faz="{fid}"]')
regs = lambda est: [c for f, c in est['rpc'] if f == 'registrar_erro']
with sync_playwright() as pw:
    # 1) erro no celular de um cliente
    b, pg, est = abrir(pw, admin=False)
    pg.goto(BASE + '#/'); pg.wait_for_selector('nav.abas', timeout=20000); pg.wait_for_timeout(800)
    pg.evaluate("setTimeout(() => { throw new TypeError('quebrou no teste') }, 0)"); pg.wait_for_timeout(600)
    r = regs(est)
    checa(len(r) == 1 and r[0]['p_mensagem'].endswith('quebrou no teste') and r[0]['p_rota'] == '#/' and r[0]['p_navegador'], f'erro no app vai para o banco com a mensagem e a tela ({r[:1]})')
    checa(r and 'piscicultura-shell' not in json.dumps(r[0].get('p_pilha') or '') and set(r[0]) == {'p_mensagem', 'p_onde', 'p_pilha', 'p_rota', 'p_versao', 'p_navegador'}, 'manda só o erro, nada de dados lançados')
    pg.evaluate("setTimeout(() => { throw new TypeError('quebrou no teste') }, 0)"); pg.wait_for_timeout(500)
    checa(len(regs(est)) == 1, 'o mesmo erro de novo não é mandado outra vez')
    pg.evaluate("() => { Promise.reject(new Error('promessa quebrada')); }"); pg.wait_for_timeout(500)
    checa(len(regs(est)) == 2 and regs(est)[1]['p_onde'] == 'promessa', 'erro em promessa também vai')
    pg.evaluate("() => { Promise.reject(new TypeError('Failed to fetch')); }"); pg.wait_for_timeout(400)
    checa(len(regs(est)) == 2, 'falha de rede (Failed to fetch) não conta como erro do app')
    pg.context.set_offline(True)
    pg.evaluate("setTimeout(() => { throw new Error('sem sinal') }, 0)"); pg.wait_for_timeout(500)
    checa(len(regs(est)) == 2, 'sem internet não tenta mandar')
    pg.context.set_offline(False)
    for i in range(15): pg.evaluate(f"setTimeout(() => {{ throw new Error('loop {i}') }}, 0)")
    pg.wait_for_timeout(1200)
    checa(len(regs(est)) == 10, f'no máximo 10 erros por vez que abre o app ({len(regs(est))})')
    b.close()
    # sem o sql/46: nada quebra
    b, pg, est = abrir(pw, admin=False, sql46=False)
    pg.goto(BASE + '#/'); pg.wait_for_selector('nav.abas', timeout=20000); pg.wait_for_timeout(500)
    pg.evaluate("setTimeout(() => { throw new Error('sem sql46') }, 0)"); pg.wait_for_timeout(600)
    checa(pg.locator('nav.abas').count() == 1 and len(est['erros']) == 1, 'sem o sql/46: o registro falha calado e o app segue')
    b.close()
    # 2) administrador
    b, pg, est = abrir(pw)
    pg.goto(BASE + '#/clientes'); pg.wait_for_selector('.cli-card', timeout=20000); pg.wait_for_timeout(600)
    a, n, l = cartao(pg, FA).inner_text(), cartao(pg, FB).inner_text(), cartao(pg, FC).inner_text()
    checa('4 erros no app em 24 h' in a, 'São Carlos: "4 erros no app em 24 h"')
    checa('2 lotes sem pesar há mais de 30 dias' in a, 'São Carlos: 2 lotes sem pesar há mais de 30 dias (um nunca pesado, um pesado há 45 dias; o de 10 dias não conta)')
    checa('Estoque nunca contado' in a, 'São Carlos: "Estoque nunca contado"')
    checa('Ainda sem lote cadastrado' in n and 'Teste acaba em 6 dias' in n, 'Sítio Novo (5 dias, sem lote, teste no fim): "Ainda sem lote cadastrado" e "Teste acaba em 6 dias"')
    checa('Estoque' not in ' '.join(x for x in n.split('\n') if 'contad' in x), 'fazenda sem lote não recebe aviso de contagem')
    checa('sem pesar' not in l and 'contar' not in l and 'erro' not in l.lower(), 'Fazenda Lua (lote de 20 dias, contou há 5 dias, sem erros) sem esses avisos')
    det = pg.locator('details.cli-erros')
    checa(det.count() == 1 and '4 erros nos últimos 7 dias' in det.inner_text(), 'lista "Erros no app" com o total dos 7 dias')
    det.locator('summary').click(); pg.wait_for_timeout(200)
    t = det.inner_text()
    checa(pg.locator('.cli-erros-lista li').count() == 4 and "reading 'kg'" in t and 'Zé' in t and '#/lancar' in t and 'lancar.js:12:5' in t, 'cada erro mostra fazenda, pessoa, tela, mensagem e onde')
    checa(pg.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'celular: sem rolar para os lados')
    pg.screenshot(path='alertas_admin.png', full_page=True)
    checa(not est['erros'], 'nenhum erro de JavaScript' + ('' if not est['erros'] else ': ' + ' | '.join(est['erros'][:2])))
    b.close()
    b, pg, est = abrir(pw, sql46=False)
    pg.goto(BASE + '#/clientes'); pg.wait_for_selector('.cli-card', timeout=20000); pg.wait_for_timeout(600)
    a = cartao(pg, FA).inner_text()
    checa('2 lotes sem pesar' in a and 'contado' not in a and pg.locator('details.cli-erros').count() == 0 and not est['erros'], 'sem o sql/46: a tela funciona, sem lista de erros nem aviso de contagem')
    b.close()
print('RESULTADO:', 'TUDO OK' if ok else 'COM FALHAS')
