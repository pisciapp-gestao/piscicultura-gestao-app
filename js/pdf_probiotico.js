// Relatório de probiótico em PDF (30/12/2026): total por produto e cada aplicação (data, tanque, dose, ração ou água, quem).
// Mesmo desenho do relatório de ração (cabeçalho, faixa de números, tabelas).
import { fmtInt, fmtData } from './util.js';
import { COR, M, LARG, TOPO, BASE, ferramentas, rodape, logoPdf, tabela } from './pdf_lote.js';

const viaTxt = (v) => (v === 'agua' ? 'Na água' : 'Na ração');
const dose = (m) => `${String(Number(m.dose)).replace('.', ',')} ${m.unidade}`;

// d: { fazenda, fontes, logo, geradoEm, geradoHora, geradoPor, titulo, periodo, individual,
//      lista:[{data, tanque, produto, dose, unidade, via, quem, obs}], produtos:[{produto, vezes, total, tanques}],
//      porTanque:[{nome, itens}], sem:[nomes] }
export function gerarPdfProbiotico(jsPDF, d) {
  const { fazenda, fontes, titulo, periodo, individual, lista, produtos, porTanque, sem } = d;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const { cor, txt, caps, linha } = ferramentas(doc, fontes);
  doc.setProperties({ title: `Probiótico aplicado - ${individual ? titulo + ' - ' : ''}${periodo}`, author: fazenda, creator: 'Gestão de Piscicultura' });
  let y = 0;
  const cabe = (h) => { if (y + h > BASE) { doc.addPage(); y = TOPO; } };
  const DIR = 210 - M;

  logoPdf(doc, d.logo, M, 8.5, 10);
  caps(fazenda, M + 13, 16, { color: COR.rio, size: 7.5 });
  caps(individual ? 'Probiótico aplicado · tanque' : 'Probiótico aplicado', DIR, 16, { align: 'right' });
  txt(titulo, M, 37, { size: 24, bold: true });
  txt(periodo, M, 45, { size: 11.5, color: COR.mudo });
  txt(`${fmtInt(lista.length)} ${lista.length === 1 ? 'aplicação' : 'aplicações'}`, DIR, 37, { size: 20, bold: true, color: COR.rio, align: 'right' });
  y = 53;

  const naAgua = lista.filter((m) => m.via === 'agua').length;
  const meta = [['Tanques com probiótico', fmtInt(porTanque.length)], ['Produtos', fmtInt(produtos.length)],
    ['Na ração / na água', `${fmtInt(lista.length - naAgua)} / ${fmtInt(naAgua)}`], ['Tanques sem aplicação', fmtInt(sem.length)]];
  cor('fill', COR.fundo); doc.roundedRect(M, y, LARG, 15, 4, 4, 'F');
  meta.forEach(([k, v], i) => { const x = M + 6 + ((LARG - 8) / 4) * i; caps(k, x, y + 5.8); txt(v, x, y + 11, { size: 10 }); });
  y += 20;

  if (sem.length) {
    doc.setFontSize(9);
    const texto = doc.splitTextToSize(`Sem probiótico no período: ${sem.join(', ')}.`, LARG - 12);
    const h = 6 + texto.length * 4.2;
    cor('fill', [253, 240, 214]); doc.roundedRect(M, y, LARG, h, 3, 3, 'F');
    txt(texto, M + 6, y + 5.6, { size: 9, color: COR.ambar });
    y += h + 5;
  }
  const titulo2 = (t, sub) => { cabe(24); txt(t, M, y + 5, { size: 12, bold: true }); if (sub) txt(sub, DIR, y + 5, { size: 8, color: COR.mudo, align: 'right' }); y += 10; };

  if (!lista.length) { txt('Nenhuma aplicação de probiótico neste período.', M, y + 2, { size: 10, color: COR.mudo }); y += 10; }
  else {
    titulo2('Total por produto');
    tabela(doc, y, [['PRODUTO', 'VEZES', 'TANQUES', 'TOTAL APLICADO']], produtos.map((p) => [p.produto, fmtInt(p.vezes), fmtInt(p.tanques), p.total]), ['left', 'right', 'right', 'right']);
    y = doc.lastAutoTable.finalY + 8;
    for (const t of porTanque) {
      titulo2(t.nome, `${fmtInt(t.itens.length)} ${t.itens.length === 1 ? 'aplicação' : 'aplicações'}`);
      tabela(doc, y, [['DATA', 'PRODUTO', 'DOSE', 'APLICAÇÃO', 'QUEM LANÇOU']],
        t.itens.map((m) => [fmtData(m.data), m.produto + (m.obs ? ` (${m.obs})` : ''), dose(m), viaTxt(m.via), m.quem]),
        ['left', 'left', 'right', 'left', 'left'], [24, 0, 26, 26, 36]);
      y = doc.lastAutoTable.finalY + 7;
    }
  }

  cabe(10);
  linha(M, y + 2, DIR, y + 2, 0.2);
  txt(`Gerado em ${fmtData(d.geradoEm)}${d.geradoHora ? ' às ' + d.geradoHora : ''}${d.geradoPor ? ' por ' + d.geradoPor : ''}.`, M, y + 7, { size: 7.5, color: COR.mudo });
  rodape(doc, fazenda, titulo, txt, caps, linha, 'Probiótico aplicado', d.logo);
  return doc;
}
