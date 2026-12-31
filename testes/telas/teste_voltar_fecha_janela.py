# Voltar do celular/navegador com uma janela de confirmação aberta: a janela fecha (cancela) e nada é gravado.
# Achado pelos agentes de uso em 30/12/2026: a janela ficava por cima da outra tela e "Registrar e encerrar" gravava.
import os
_ARQ = os.path.abspath(__file__)
_SRC = open(os.path.join(os.path.dirname(_ARQ), 'teste_venda.py'), encoding='utf-8').read()
exec(_SRC.split('\nwith sync_playwright() as pw:\n')[0].replace('_ARQ = os.path.abspath(__file__)', ''))
with sync_playwright() as pw:
    b = pw.chromium.launch(**LANCAR)
    pg = abrir_em(b, 'dono'); form(pg)
    pg.click('#desp-tipo [data-desp=total]'); pg.fill('#desp-qtd', '2000'); pg.fill('#desp-bruto', '1200')
    pg.click('#f button[type=submit]'); pg.wait_for_selector('.dialogo', timeout=15000); pg.wait_for_timeout(300)
    pg.go_back(); pg.wait_for_timeout(1200)
    checa(pg.locator('.dialogo').count() == 0, 'voltar fecha a janela "Encerrar o lote?"')
    pg.wait_for_timeout(1500)
    checa(not desp(), f'nada foi gravado depois do voltar {desp()}')
    form(pg); pg.fill('#desp-qtd', '100'); pg.fill('#desp-bruto', '200')
    pg.click('#f button[type=submit]'); pg.wait_for_timeout(2500)
    if pg.locator('.dialogo [data-ok]').count(): pg.locator('.dialogo [data-ok]').first.click(); pg.wait_for_timeout(2500)
    checa(len(desp()) == 1, 'depois disso, lançar normalmente continua funcionando')
    b.close()
print('RESULTADO: TUDO OK' if ok else 'RESULTADO: HOUVE FALHA')
