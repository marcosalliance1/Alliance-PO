// Relatório financeiro de UM projeto (ou do filtro digitado) em PDF "de apresentação":
// capa com KPIs, receita × despesa por ano, composição da receita, despesas por conta gerencial e fornecedores.
// Regra de conta (igual ao card "Resultado Caixa" e aos visuais de resultado do Financeiro):
//   receita = só lançamentos LIQUIDADOS do boletim; despesa = títulos do CAP + tarifas bancárias do boletim.
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { BoletimRecord, CAPRecord } from '../hooks/useFinanceiro'

type RGB = [number, number, number]

const COR = {
  tinta:   [17, 24, 39] as RGB,
  marinho: [15, 23, 42] as RGB,
  cinza:   [100, 116, 139] as RGB,
  linha:   [226, 232, 240] as RGB,
  fundo:   [248, 250, 252] as RGB,
  vermelho: [233, 69, 96] as RGB,
  verde:   [5, 150, 105] as RGB,
  azul:    [0, 120, 212] as RGB,
  coral:   [249, 115, 22] as RGB,
  ambar:   [254, 243, 199] as RGB,
  ambarTexto: [146, 64, 14] as RGB,
}

// ─── Modelo (puro, testável) ───────────────────────────────────────

export interface RelatorioProjeto {
  filtro: string
  projetos: string[]
  periodo: { de: string; ate: string } | null
  receitaRealizada: number
  receitaAberta: number
  receitaAbertaQtd: number
  maiorAberto: { valor: number; venc: string | null } | null
  despesaTotal: number
  despesaPaga: number
  despesaAberta: number
  resultado: number
  margem: number
  porAno: { ano: string; receita: number; despesa: number }[]
  receitasPorConta: { conta: string; valor: number }[]
  despesasPorConta: { conta: string; pago: number; aberto: number; total: number }[]
  fornecedores: { nome: string; total: number; titulos: number; conta: string }[]
}

const ehTarifa = (c: string | null | undefined) => (c ?? '').toUpperCase().trim() === 'TARIFAS BANCARIAS'

export function calcularRelatorioProjeto(boletim: BoletimRecord[], cap: CAPRecord[], filtro: string): RelatorioProjeto {
  const fp = filtro.toLowerCase().trim()
  const okCentro = (c: string | null | undefined) => !fp || (c ?? '').toLowerCase().includes(fp)
  const bol = boletim.filter(r => okCentro(r.desc_centro_custo))
  const cp = cap.filter(r => okCentro(r.desc_centro_custo))

  const projetos = [...new Set([...bol, ...cp].map(r => (r.desc_centro_custo ?? '').trim()).filter(Boolean))].sort()
  const datas: string[] = []
  const anoDe = (d: string | null | undefined) => (d && /^\d{4}/.test(d) ? d.slice(0, 4) : null)

  let receitaRealizada = 0, receitaAberta = 0, receitaAbertaQtd = 0
  let maiorAberto: RelatorioProjeto['maiorAberto'] = null
  const porAno: Record<string, { ano: string; receita: number; despesa: number }> = {}
  const ano = (a: string) => (porAno[a] ??= { ano: a, receita: 0, despesa: 0 })
  const recConta: Record<string, number> = {}
  const despConta: Record<string, { conta: string; pago: number; aberto: number; total: number }> = {}
  const forn: Record<string, { nome: string; total: number; titulos: number; porConta: Record<string, number> }> = {}

  for (const r of bol) {
    if (r.tipo !== 'RECEITA') continue
    const v = r.v_lancamento ?? 0
    if (r.situacao === 'LIQUIDADO') {
      receitaRealizada += v
      const conta = r.desc_conta_gerencial || 'Outras'
      recConta[conta] = (recConta[conta] ?? 0) + v
      const a = anoDe(r.d_competencia); if (a) ano(a).receita += v
      if (r.d_competencia) datas.push(r.d_competencia)
    } else {
      receitaAberta += v; receitaAbertaQtd++
      if (!maiorAberto || v > maiorAberto.valor) maiorAberto = { valor: v, venc: r.d_vencimento ?? null }
    }
  }

  const somaDespesa = (conta: string, fornecedor: string, v: number, liquidado: boolean, comp: string | null) => {
    const c = (despConta[conta] ??= { conta, pago: 0, aberto: 0, total: 0 })
    if (liquidado) c.pago += v; else c.aberto += v
    c.total += v
    const f = (forn[fornecedor] ??= { nome: fornecedor, total: 0, titulos: 0, porConta: {} })
    f.total += v; f.titulos++
    f.porConta[conta] = (f.porConta[conta] ?? 0) + v
    const a = anoDe(comp); if (a) ano(a).despesa += v
    if (comp) datas.push(comp)
  }
  for (const r of cp) somaDespesa(r.desc_conta_gerencial || 'Outras', (r.fantasia_fornecedor || 'Sem fornecedor').trim(), r.v_titulo ?? 0, r.situacao === 'LIQUIDADO', r.d_competencia)
  for (const r of bol) {
    if (r.tipo !== 'DESPESA' || !ehTarifa(r.desc_conta_gerencial)) continue
    somaDespesa('TARIFAS BANCARIAS', 'Bancos (tarifas)', r.v_lancamento ?? 0, r.situacao === 'LIQUIDADO', r.d_competencia)
  }

  const despesasPorConta = Object.values(despConta).sort((a, b) => b.total - a.total)
  const despesaTotal = despesasPorConta.reduce((s, c) => s + c.total, 0)
  const despesaPaga = despesasPorConta.reduce((s, c) => s + c.pago, 0)
  const resultado = receitaRealizada - despesaTotal
  datas.sort()

  return {
    filtro: filtro.trim(),
    projetos,
    periodo: datas.length ? { de: datas[0], ate: datas[datas.length - 1] } : null,
    receitaRealizada, receitaAberta, receitaAbertaQtd, maiorAberto,
    despesaTotal, despesaPaga, despesaAberta: despesaTotal - despesaPaga,
    resultado,
    margem: receitaRealizada > 0 ? (resultado / receitaRealizada) * 100 : 0,
    porAno: Object.values(porAno).sort((a, b) => a.ano.localeCompare(b.ano)),
    receitasPorConta: Object.entries(recConta).filter(([, v]) => v > 0).map(([conta, valor]) => ({ conta, valor })).sort((a, b) => b.valor - a.valor),
    despesasPorConta,
    fornecedores: Object.values(forn)
      .map(f => ({ nome: f.nome, total: f.total, titulos: f.titulos, conta: Object.entries(f.porConta).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '' }))
      .sort((a, b) => b.total - a.total),
  }
}

// ─── Formatação ────────────────────────────────────────────────────

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const pct = (v: number, casas = 1) => `${v.toFixed(casas).replace('.', ',')}%`
function compacto(v: number): string {
  const a = Math.abs(v), s = v < 0 ? '-' : ''
  if (a >= 1e6) return `${s}R$ ${(a / 1e6).toFixed(2).replace('.', ',')} mi`
  if (a >= 1e3) return `${s}R$ ${Math.round(a / 1e3)} mil`
  return `${s}R$ ${Math.round(a)}`
}
const dataBR = (iso: string | null | undefined) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : '—' }
const PEQUENAS = new Set(['de', 'do', 'da', 'dos', 'das', 'e', 'a', 'o', 'em', 'com', 'para'])
const SIGLAS = new Set(['iss', 'irpj', 'dj', 'djs', 'bh', 'cmmg', 'pf', 'pj'])
function bonito(s: string): string {
  const t = s.replace(/^\[ALLIANCE\]\s*/i, '').trim().toLowerCase()
  return t.split(' ').map((p, i) => (SIGLAS.has(p) ? p.toUpperCase() : i > 0 && PEQUENAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1))).join(' ')
}
function cortar(doc: jsPDF, txt: string, largura: number): string {
  if (doc.getTextWidth(txt) <= largura) return txt
  let t = txt
  while (t.length > 1 && doc.getTextWidth(t + '…') > largura) t = t.slice(0, -1)
  return t.trimEnd() + '…'
}

// ─── Desenho ───────────────────────────────────────────────────────

const PW = 210, PH = 297, M = 14, CW = PW - M * 2

function cabecalhoCapa(doc: jsPDF, r: RelatorioProjeto, logo: string | null) {
  doc.setFillColor(...COR.marinho); doc.rect(0, 0, PW, 46, 'F')
  doc.setFillColor(...COR.vermelho); doc.rect(0, 46, PW, 1.6, 'F')
  if (logo) { try { doc.addImage(logo, 'PNG', M, 8, 28, 20); } catch { /* sem logo, segue */ } }
  const x = logo ? M + 34 : M
  doc.setTextColor(148, 163, 184); doc.setFont('helvetica', 'bold'); doc.setFontSize(8)
  doc.text('RELATÓRIO FINANCEIRO DO PROJETO', x, 14)
  doc.setTextColor(255, 255, 255); doc.setFontSize(19)
  const titulo = r.projetos.length === 1 ? r.projetos[0] : r.projetos.length > 1 ? (r.filtro ? r.filtro.toUpperCase() : 'TODOS OS PROJETOS') : (r.filtro.toUpperCase() || 'SEM DADOS')
  doc.text(cortar(doc, titulo, PW - x - M), x, 24)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(203, 213, 225)
  const sub = r.projetos.length > 1
    ? `${r.projetos.length} projetos: ${r.projetos.slice(0, 4).join(' · ')}${r.projetos.length > 4 ? ' …' : ''}`
    : 'Dados do ERP Everest (boletim financeiro + contas a pagar)'
  doc.text(cortar(doc, sub, PW - x - M), x, 31)
  const per = r.periodo ? `Competência de ${dataBR(r.periodo.de)} a ${dataBR(r.periodo.ate)}  ·  Emitido em ${new Date().toLocaleDateString('pt-BR')}` : `Emitido em ${new Date().toLocaleDateString('pt-BR')}`
  doc.text(per, x, 37)
}

function cabecalhoCompacto(doc: jsPDF, r: RelatorioProjeto) {
  doc.setFillColor(...COR.marinho); doc.rect(0, 0, PW, 14, 'F')
  doc.setFillColor(...COR.vermelho); doc.rect(0, 14, PW, 1, 'F')
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(9)
  const t = r.projetos.length === 1 ? r.projetos[0] : (r.filtro ? r.filtro.toUpperCase() : 'TODOS OS PROJETOS')
  doc.text(cortar(doc, t, CW - 40), M, 9)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(148, 163, 184)
  doc.text('Relatório financeiro', PW - M, 9, { align: 'right' })
}

function rodape(doc: jsPDF, pagina: number, total: number, atualizadoEm?: string) {
  doc.setDrawColor(...COR.linha); doc.setLineWidth(0.3); doc.line(M, PH - 13, PW - M, PH - 13)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...COR.cinza)
  doc.text(`Alliance Cerimonial  ·  P&D${atualizadoEm ? `  ·  Dados do Everest: ${atualizadoEm}` : ''}`, M, PH - 8)
  doc.text(`Página ${pagina} de ${total}`, PW - M, PH - 8, { align: 'right' })
}

function secao(doc: jsPDF, y: number, titulo: string, nota?: string): number {
  doc.setFillColor(...COR.vermelho); doc.rect(M, y - 3.6, 1.6, 5, 'F')
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...COR.tinta)
  doc.text(titulo, M + 4, y)
  if (nota) { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...COR.cinza); doc.text(nota, PW - M, y, { align: 'right' }) }
  return y + 5
}

function cartao(doc: jsPDF, x: number, y: number, w: number, h: number, rotulo: string, valor: string, sub: string, cor: RGB) {
  doc.setFillColor(...COR.fundo); doc.setDrawColor(...COR.linha); doc.setLineWidth(0.3)
  doc.roundedRect(x, y, w, h, 2, 2, 'FD')
  doc.setFillColor(...cor); doc.roundedRect(x, y, w, 1.6, 0.8, 0.8, 'F')
  doc.setFont('helvetica', 'bold'); doc.setFontSize(6.8); doc.setTextColor(...COR.cinza)
  doc.text(rotulo.toUpperCase(), x + 3, y + 7)
  doc.setFontSize(11.5); doc.setTextColor(...cor)
  doc.text(cortar(doc, valor, w - 6), x + 3, y + 14.5)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...COR.cinza)
  doc.text(cortar(doc, sub, w - 6), x + 3, y + 20)
}

function graficoAnos(doc: jsPDF, y: number, dados: RelatorioProjeto['porAno']): number {
  const h = 48, x0 = M + 22, w = CW - 22
  if (!dados.length) { doc.setFontSize(8); doc.setTextColor(...COR.cinza); doc.text('Sem lançamentos com data de competência.', M, y + 8); return y + 14 }
  const max = Math.max(...dados.flatMap(d => [d.receita, d.despesa]), 1)
  const topo = y + 4, base = y + h - 10, alt = base - topo
  doc.setLineWidth(0.2)
  for (let i = 0; i <= 3; i++) {
    const gy = base - (alt * i) / 3
    doc.setDrawColor(...COR.linha); doc.line(x0, gy, x0 + w, gy)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...COR.cinza)
    doc.text(compacto((max * i) / 3), x0 - 2, gy + 1.2, { align: 'right' })
  }
  const grupo = w / dados.length
  const bw = Math.min(14, grupo / 3.2)
  dados.forEach((d, i) => {
    const cx = x0 + grupo * i + grupo / 2
    const barras: [number, RGB, number][] = [[d.receita, COR.verde, cx - bw - 0.6], [d.despesa, COR.vermelho, cx + 0.6]]
    for (const [v, cor, bx] of barras) {
      const bh = Math.max(0.4, (v / max) * alt)
      doc.setFillColor(...cor); doc.roundedRect(bx, base - bh, bw, bh, 0.8, 0.8, 'F')
      doc.setFont('helvetica', 'bold'); doc.setFontSize(6.3); doc.setTextColor(...cor)
      doc.text(compacto(v), bx + bw / 2, base - bh - 1.4, { align: 'center' })
    }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...COR.tinta)
    doc.text(d.ano, cx, base + 5, { align: 'center' })
  })
  // legenda
  const ly = y + h - 1.5
  doc.setFillColor(...COR.verde); doc.rect(x0 + w / 2 - 30, ly - 2.2, 3, 3, 'F')
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...COR.tinta); doc.text('Receita realizada', x0 + w / 2 - 25.5, ly)
  doc.setFillColor(...COR.vermelho); doc.rect(x0 + w / 2 + 6, ly - 2.2, 3, 3, 'F'); doc.text('Despesas', x0 + w / 2 + 10.5, ly)
  return y + h + 4
}

function barras(doc: jsPDF, y: number, itens: { rotulo: string; valor: number }[], total: number, cor: RGB, linhaH = 8.2): number {
  const labW = 58, valW = 44, areaW = CW - labW - valW - 4
  const max = Math.max(...itens.map(i => i.valor), 1)
  itens.forEach((it, i) => {
    const yy = y + i * linhaH
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...COR.tinta)
    doc.text(cortar(doc, it.rotulo, labW - 2), M, yy + 3.6)
    doc.setFillColor(241, 245, 249); doc.roundedRect(M + labW, yy + 0.8, areaW, 4, 1, 1, 'F')
    doc.setFillColor(...cor); doc.roundedRect(M + labW, yy + 0.8, Math.max(0.8, (it.valor / max) * areaW), 4, 1, 1, 'F')
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...COR.tinta)
    doc.text(brl(it.valor), PW - M - 14, yy + 3.8, { align: 'right' })
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...COR.cinza); doc.setFontSize(7.5)
    doc.text(total > 0 ? pct((it.valor / total) * 100) : '—', PW - M, yy + 3.8, { align: 'right' })
  })
  return y + itens.length * linhaH
}

export interface OpcoesRelatorio { logo?: string | null; atualizadoEm?: string }

export function montarRelatorioProjeto(boletim: BoletimRecord[], cap: CAPRecord[], filtro: string, opcoes: OpcoesRelatorio = {}): jsPDF {
  const r = calcularRelatorioProjeto(boletim, cap, filtro)
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })

  // ── Página 1: capa + resumo ──
  cabecalhoCapa(doc, r, opcoes.logo ?? null)
  let y = 60
  const cw = (CW - 9) / 4
  cartao(doc, M, y, cw, 24, 'Receita realizada', brl(r.receitaRealizada), 'lançamentos liquidados', COR.verde)
  cartao(doc, M + (cw + 3), y, cw, 24, 'Despesas', brl(r.despesaTotal), `${brl(r.despesaPaga)} já pagas`, COR.vermelho)
  cartao(doc, M + (cw + 3) * 2, y, cw, 24, 'Resultado', brl(r.resultado), 'receita realizada menos despesas', r.resultado >= 0 ? COR.verde : COR.vermelho)
  cartao(doc, M + (cw + 3) * 3, y, cw, 24, 'Margem', pct(r.margem), 'resultado sobre a receita realizada', COR.azul)
  y += 30

  // faixa de avisos (o que está em aberto e fora/dentro da conta)
  const avisos: string[] = []
  if (r.receitaAbertaQtd > 0) {
    avisos.push(`A receber em aberto: ${brl(r.receitaAberta)} (${r.receitaAbertaQtd} lançamento${r.receitaAbertaQtd > 1 ? 's' : ''}) — fica FORA do resultado.${r.maiorAberto ? ` Maior: ${brl(r.maiorAberto.valor)}, venc. ${dataBR(r.maiorAberto.venc)}.` : ''}`)
  }
  if (r.despesaAberta > 0.005) avisos.push(`Despesas ainda não pagas: ${brl(r.despesaAberta)} — já estão INCLUÍDAS nas despesas acima.`)
  if (avisos.length) {
    const linhas = avisos.flatMap(a => doc.splitTextToSize(a, CW - 8) as string[])
    const hh = linhas.length * 4 + 5
    doc.setFillColor(...COR.ambar); doc.roundedRect(M, y, CW, hh, 2, 2, 'F')
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(...COR.ambarTexto)
    linhas.forEach((l, i) => doc.text(l, M + 4, y + 5.2 + i * 4))
    y += hh + 7
  } else y += 2

  y = secao(doc, y + 3, 'Receita × despesa por ano', 'por data de competência')
  y = graficoAnos(doc, y + 2, r.porAno) + 6

  y = secao(doc, y, 'De onde vem a receita', 'receita realizada por conta gerencial')
  const top = r.receitasPorConta.slice(0, 6).map(c => ({ rotulo: bonito(c.conta), valor: c.valor }))
  const resto = r.receitasPorConta.slice(6).reduce((s, c) => s + c.valor, 0)
  if (resto > 0) top.push({ rotulo: 'Outras contas', valor: resto })
  if (top.length) y = barras(doc, y + 2, top, r.receitaRealizada, COR.verde, 7.4)
  else { doc.setFontSize(8); doc.setTextColor(...COR.cinza); doc.text('Sem receita realizada neste filtro.', M, y + 6); y += 8 }
  let notaDesenhada = false
  if (y + 10 + 24 < PH - 16) { desenharNota(doc, y + 10); notaDesenhada = true }

  // ── Página 2+: despesas ──
  doc.addPage()
  y = 28
  y = secao(doc, y, 'Para onde vai o dinheiro', 'despesas por conta gerencial')
  const dTop = r.despesasPorConta.slice(0, 8).map(c => ({ rotulo: bonito(c.conta), valor: c.total }))
  const dResto = r.despesasPorConta.slice(8).reduce((s, c) => s + c.total, 0)
  if (dResto > 0) dTop.push({ rotulo: `Demais (${r.despesasPorConta.length - 8} contas)`, valor: dResto })
  if (dTop.length) y = barras(doc, y + 2, dTop, r.despesaTotal, COR.coral, 7.4)
  else { doc.setFontSize(8); doc.setTextColor(...COR.cinza); doc.text('Sem despesas neste filtro.', M, y + 6); y += 8 }

  if (r.despesasPorConta.length) {
    y = secao(doc, y + 8, 'Detalhe por conta gerencial')
    autoTable(doc, {
      startY: y + 1,
      margin: { top: 22, left: M, right: M, bottom: 18 },
      head: [['Conta gerencial', 'Pago', 'Em aberto', 'Total', '% do total']],
      body: r.despesasPorConta.map(c => [bonito(c.conta), c.pago > 0.005 ? brl(c.pago) : '—', c.aberto > 0.005 ? brl(c.aberto) : '—', brl(c.total), pct(r.despesaTotal > 0 ? (c.total / r.despesaTotal) * 100 : 0)]),
      foot: [['Total', brl(r.despesaPaga), r.despesaAberta > 0.005 ? brl(r.despesaAberta) : '—', brl(r.despesaTotal), '100%']],
      styles: { fontSize: 7.6, cellPadding: 1.35, textColor: COR.tinta, lineColor: COR.linha, lineWidth: 0.1 },
      rowPageBreak: 'avoid',
      headStyles: { fillColor: COR.marinho, textColor: [255, 255, 255], fontStyle: 'bold' },
      footStyles: { fillColor: [226, 232, 240], textColor: COR.tinta, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: COR.fundo },
      columnStyles: { 0: { cellWidth: 'auto' }, 1: { halign: 'right', cellWidth: 31 }, 2: { halign: 'right', cellWidth: 28 }, 3: { halign: 'right', cellWidth: 31, fontStyle: 'bold' }, 4: { halign: 'right', cellWidth: 20 } },
      showFoot: 'lastPage',
    })
    // @ts-expect-error — lastAutoTable é adicionado pelo plugin
    y = (doc.lastAutoTable?.finalY ?? y) + 10
  }

  // ── Fornecedores ──
  const fTop = r.fornecedores.slice(0, 12)
  if (fTop.length) {
    if (y > PH - 90) { doc.addPage(); y = 28 }
    y = secao(doc, y, 'Principais fornecedores', `${r.fornecedores.length} no total`)
    autoTable(doc, {
      startY: y + 1,
      margin: { top: 22, left: M, right: M, bottom: 18 },
      head: [['#', 'Fornecedor', 'Conta principal', 'Títulos', 'Total', '% despesas']],
      body: fTop.map((f, i) => [String(i + 1), f.nome, bonito(f.conta), String(f.titulos), brl(f.total), pct(r.despesaTotal > 0 ? (f.total / r.despesaTotal) * 100 : 0)]),
      styles: { fontSize: 7.8, cellPadding: 1.9, textColor: COR.tinta, lineColor: COR.linha, lineWidth: 0.1 },
      headStyles: { fillColor: COR.marinho, textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: COR.fundo },
      columnStyles: { 0: { cellWidth: 8, halign: 'center' }, 1: { cellWidth: 'auto' }, 2: { cellWidth: 44 }, 3: { halign: 'right', cellWidth: 15 }, 4: { halign: 'right', cellWidth: 31, fontStyle: 'bold' }, 5: { halign: 'right', cellWidth: 22 } },
    })
    // @ts-expect-error — lastAutoTable é adicionado pelo plugin
    y = (doc.lastAutoTable?.finalY ?? y) + 8
  }

  // ── Como ler (se não coube na página 1, vai ao final) ──
  if (!notaDesenhada) { if (y > PH - 50) { doc.addPage(); y = 28 } desenharNota(doc, y) }

  // cabeçalho compacto + rodapé em todas as páginas
  const total = doc.getNumberOfPages()
  for (let p = 1; p <= total; p++) {
    doc.setPage(p)
    if (p > 1) cabecalhoCompacto(doc, r)
    rodape(doc, p, total, opcoes.atualizadoEm)
  }
  return doc
}

function desenharNota(doc: jsPDF, y: number): number {
  const nota = 'Como ler este relatório: a receita considera apenas lançamentos liquidados no boletim financeiro do Everest; o que ainda está a receber aparece à parte e não entra no resultado. As despesas somam os títulos do contas a pagar (pagos e em aberto) mais as tarifas bancárias do boletim. Fornecedor "Alliance" são rateios e custos internos lançados no projeto.'
  const nl = doc.splitTextToSize(nota, CW - 8) as string[]
  doc.setFillColor(...COR.fundo); doc.setDrawColor(...COR.linha); doc.roundedRect(M, y, CW, nl.length * 3.8 + 7, 2, 2, 'FD')
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.4); doc.setTextColor(...COR.cinza)
  nl.forEach((l, i) => doc.text(l, M + 4, y + 5.5 + i * 3.8))
  return y + nl.length * 3.8 + 7
}

export function gerarRelatorioProjeto(boletim: BoletimRecord[], cap: CAPRecord[], filtro: string, opcoes: OpcoesRelatorio = {}): void {
  const doc = montarRelatorioProjeto(boletim, cap, filtro, opcoes)
  const nome = (filtro.trim() || 'geral').replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '')
  doc.save(`Alliance_Relatorio_${nome}_${new Date().toISOString().slice(0, 10)}.pdf`)
}
