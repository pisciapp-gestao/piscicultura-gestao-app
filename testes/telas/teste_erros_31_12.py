# Correções de 31/12/2026 (achados dos agentes de uso que faltavam):
# 1) vendor/supabase.js não chega: "O app não abriu" com "Tentar de novo" (antes: "chave do Supabase não configurada").
# 2) nenhum JavaScript chega: depois de 30 s aparece o link "Tentar de novo" (só HTML+CSS).
# 3) relatório com 6 abas no celular estreito: a aba escolhida ("Registros") fica inteira à vista.
# 4) Salvar com sinal fraco: o botão mostra "Salvando…" enquanto confere.
import os
_ARQ = os.path.abspath(__file__)
_SRC = open(os.path.join(os.path.dirname(_ARQ), 'teste_venda.py'), encoding='utf-8').read()
exec(_SRC.split('\nwith sync_playwright() as pw:\n')[0].replace('_ARQ = os.path.abspath(__file__)', ''))

with sync_playwright() as pw:
    b = pw.chromium.launch(**LANCAR)
    # 1) supabase.js não chega
    pg = b.new_page(reduced_motion='reduce', viewport={'width': 390, 'height': 844})
    pg.route('**/vendor/supabase.js*', lambda r, q: r.abort())
    pg.goto(BASE + '#/'); pg.wait_for_timeout(2500)
    t = pg.inner_text('#root')
    checa(pg.locator('.carga-falhou #carga-tentar').count() == 1 and 'não configurada' not in t, f'supabase.js não chegou: "O app não abriu" + Tentar de novo ({t[:60]!r})')
    pg.close()
    # 2) nenhum script chega
    pg = b.new_page(reduced_motion='reduce', viewport={'width': 390, 'height': 844})
    pg.route('**/*.js*', lambda r, q: r.abort())
    pg.goto(BASE + '#/'); pg.wait_for_timeout(2000)
    checa(not pg.locator('.carga-lenta a').is_visible(), 'sem JavaScript: o link não aparece antes da hora')
    pg.wait_for_timeout(30000)
    checa(pg.locator('.carga-lenta a').is_visible(), 'sem JavaScript: depois de 30 s aparece "Tentar de novo"')
    pg.close()
    # 3) abas do relatório num celular de 360 px
    pg = abrir_em(b, 'dono'); pg.set_viewport_size({'width': 360, 'height': 740})
    est['despescas'] = [dict(LINHA)]; est['despesca_vendas'] = []
    pg.goto(BASE + f'#/relatorio/{L1}'); pg.wait_for_selector('.seg button[data-aba=registros]', timeout=15000); pg.wait_for_timeout(500)
    pg.click('.seg button[data-aba=registros]'); pg.wait_for_timeout(700)
    caixa = pg.evaluate("""() => { const s = document.querySelector('.seg[role=tablist]'), b = s.querySelector('button.on'); const a = s.getBoundingClientRect(), c = b.getBoundingClientRect();
        return { dentro: c.left >= a.left - 1 && c.right <= a.right + 1, aba: b.dataset.aba, esmaece: s.classList.contains('transborda'), sobra: s.scrollWidth - s.clientWidth, fim: a.right - c.right }; }""")
    checa(caixa['aba'] == 'registros' and caixa['dentro'] and (not caixa['esmaece'] or caixa['fim'] >= 20), f'360 px: aba "Registros" inteira à vista {caixa}')
    pg.screenshot(path='abas_360.png')
    pg.close()
    # 4) Salvar mostra "Salvando…"
    pg = abrir_em(b, 'dono'); form(pg)
    pg.evaluate("""() => { window.__txt = []; const b = document.querySelector('#f button[type=submit]');
        new MutationObserver(() => window.__txt.push(b.textContent)).observe(b, { childList: true, characterData: true, subtree: true }); }""")
    pg.fill('#desp-qtd', '120'); pg.fill('#desp-bruto', '300'); pg.click('#f button[type=submit]'); pg.wait_for_timeout(2500)
    if pg.locator('.dialogo [data-ok]').count(): pg.locator('.dialogo [data-ok]').first.click(); pg.wait_for_timeout(2500)
    txt = pg.evaluate('window.__txt || []')
    checa('Salvando…' in txt, f'Salvar: o botão mostra "Salvando…" {txt}')
    checa(len(desp()) == 1, 'e o lançamento é salvo normalmente')
    pg.close()
    b.close()
checa(not erros_js, f'sem erro de JavaScript {erros_js[:2]}')
print('RESULTADO: TUDO OK' if ok else 'RESULTADO: HOUVE FALHA')
