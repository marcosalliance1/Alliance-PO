import * as XLSX from 'xlsx'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { Orcamento, ItemOrcamento } from '../types'
import { EVENT_TYPE_LABELS } from '../data/defaults'
import { formatDate } from './formatters'
import allianceLogo from '../../../assets/alliance-logo.png'

// Relatório de BV (margem da Alliance) por centro de custo → festa → item, pela data do evento.
// Gera Excel (2 abas) e/ou PDF.

const SECOES: [string, (o: Orcamento) => ItemOrcamento[]][] = [
  ['Operação / Estrutura', o => o.operacaoEstrutura],
  ['Equipe', o => o.equipe],
  ['Atração', o => o.atracao],
  ['A&B — Alim. e Bebidas', o => o.abBebidas],
  ['Extras', o => o.extras],
]
// BV = V.Cliente − Total Pago. Itens "Pago (Comissão)" não geram BV.
const bvDe = (i: ItemOrcamento) => (i.status === 'PAGO_COMISSAO' ? 0 : i.valorPassadoCliente - i.totalPagoReal)
const itensDe = (o: Orcamento) => SECOES.flatMap(([, g]) => g(o))
const centroDe = (o: Orcamento) => `${o.instituicao || '—'} — ${o.turma || '—'}`
const dataSort = (o: Orcamento) => o.data || '9999-99-99'

interface LinhaBV {
  o: Orcamento; secao: string; item: string; fornecedor: string
  vCliente: number; pago: number; bv: number
}
function coletar(orcs: Orcamento[]): LinhaBV[] {
  const linhas: LinhaBV[] = []
  for (const o of orcs)
    for (const [secao, getItems] of SECOES)
      for (const i of getItems(o)) {
        const bv = bvDe(i)
        if (bv === 0) continue // só itens que GERARAM BV
        linhas.push({
          o, secao, item: i.item || '—',
          fornecedor: (i.fornecedor || '').split('||').map(f => f.trim()).filter(Boolean).join(' / '),
          vCliente: i.valorPassadoCliente, pago: i.totalPagoReal, bv,
        })
      }
  return linhas
}
const bvPct = (bv: number, pago: number) => (pago > 0 ? +((bv / pago) * 100).toFixed(1) : '')

// ─── Excel ────────────────────────────────────────────────────────────────────
export function exportarBVExcel(orcs: Orcamento[]) {
  const linhas = coletar(orcs).sort((a, b) =>
    dataSort(a.o).localeCompare(dataSort(b.o)) || centroDe(a.o).localeCompare(centroDe(b.o)) || b.bv - a.bv)

  // Aba 1 — Resumo por Festa
  const festas = orcs
    .map(o => {
      const its = itensDe(o)
      return { o, pago: its.reduce((s, i) => s + i.totalPagoReal, 0), bv: its.reduce((s, i) => s + bvDe(i), 0) }
    })
    .filter(f => f.bv !== 0 || f.pago !== 0)
    .sort((a, b) => dataSort(a.o).localeCompare(dataSort(b.o)))
  const resumo = [
    ['Data', 'Centro de Custo (Instituição — Turma)', 'Evento', 'Total Pago', 'BV', 'Margem %'],
    ...festas.map(f => [formatDate(f.o.data), centroDe(f.o), EVENT_TYPE_LABELS[f.o.tipo] || f.o.tipo, f.pago, f.bv, bvPct(f.bv, f.pago)]),
    [],
    ['', '', 'TOTAL', festas.reduce((s, f) => s + f.pago, 0), festas.reduce((s, f) => s + f.bv, 0), ''],
  ]
  const wsRes = XLSX.utils.aoa_to_sheet(resumo)
  wsRes['!cols'] = [{ wch: 12 }, { wch: 34 }, { wch: 22 }, { wch: 14 }, { wch: 14 }, { wch: 10 }]

  // Aba 2 — BV Detalhado (item a item)
  const det = [
    ['Data', 'Instituição', 'Turma', 'Evento', 'Seção', 'Item', 'Fornecedor', 'V. Cliente', 'Total Pago', 'BV', 'BV %'],
    ...linhas.map(l => [
      formatDate(l.o.data), l.o.instituicao || '—', l.o.turma || '—', EVENT_TYPE_LABELS[l.o.tipo] || l.o.tipo,
      l.secao, l.item, l.fornecedor, l.vCliente, l.pago, l.bv, bvPct(l.bv, l.pago),
    ]),
    [],
    ['', '', '', '', '', '', 'TOTAL', '', linhas.reduce((s, l) => s + l.pago, 0), linhas.reduce((s, l) => s + l.bv, 0), ''],
  ]
  const wsDet = XLSX.utils.aoa_to_sheet(det)
  wsDet['!cols'] = [{ wch: 12 }, { wch: 18 }, { wch: 14 }, { wch: 20 }, { wch: 20 }, { wch: 26 }, { wch: 24 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 8 }]

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, wsRes, 'Resumo por Festa')
  XLSX.utils.book_append_sheet(wb, wsDet, 'BV Detalhado')
  XLSX.writeFile(wb, `BV_Alliance_${new Date().toISOString().slice(0, 10)}.xlsx`)
}

// ─── PDF ──────────────────────────────────────────────────────────────────────
const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export async function exportarBVPDF(orcs: Orcamento[]) {
  const logoImg = await new Promise<HTMLImageElement>((resolve) => {
    const img = new Image(); img.onload = () => resolve(img); img.onerror = () => resolve(img); img.src = allianceLogo
  })
  const hasLogo = logoImg.naturalWidth > 0
  const logoRatio = hasLogo ? logoImg.naturalWidth / logoImg.naturalHeight : 4
  const logoH = 4.5, logoW = logoH * logoRatio

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  doc.setFillColor(255, 255, 255); doc.rect(0, 0, 297, 210, 'F')

  // Agrupa por centro de custo; centros ordenados pela festa mais antiga; festas por data.
  const linhas = coletar(orcs)
  const porCentro = new Map<string, LinhaBV[]>()
  for (const l of linhas) {
    const k = centroDe(l.o)
    if (!porCentro.has(k)) porCentro.set(k, [])
    porCentro.get(k)!.push(l)
  }
  const centros = [...porCentro.entries()]
    .map(([centro, ls]) => ({ centro, ls: ls.sort((a, b) => dataSort(a.o).localeCompare(dataSort(b.o))), min: ls.reduce((m, l) => dataSort(l.o) < m ? dataSort(l.o) : m, '9999') }))
    .sort((a, b) => a.min.localeCompare(b.min))

  const ACC: [number, number, number] = [233, 69, 96]
  const HDR: [number, number, number] = [26, 26, 46]
  const GREEN: [number, number, number] = [0, 120, 80]
  const RED: [number, number, number] = [200, 50, 50]
  const bvColor = (n: number): [number, number, number] => (n < 0 ? RED : GREEN)
  const emitidoEm = new Date().toLocaleDateString('pt-BR')
  const totalGeralBV = linhas.reduce((s, l) => s + l.bv, 0)
  const lastY = () => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 0

  // Resumo por centro de custo (uma linha por centro) — base do quadro-resumo e das margens.
  const resumoCentros = centros.map(({ centro, ls }) => {
    const orcsU = [...new Map(ls.map(l => [l.o.id, l.o])).values()]
    const pago = orcsU.reduce((s, o) => s + itensDe(o).reduce((a, i) => a + i.totalPagoReal, 0), 0)
    const bv = ls.reduce((s, l) => s + l.bv, 0)
    return { centro, eventos: orcsU.length, pago, bv }
  })
  const totalPagoGeral = resumoCentros.reduce((s, r) => s + r.pago, 0)
  const totalEventos = resumoCentros.reduce((s, r) => s + r.eventos, 0)

  // Cabeçalho da 1ª página
  doc.setFillColor(...ACC); doc.rect(0, 0, 297, 16, 'F')
  if (hasLogo) doc.addImage(logoImg, 'PNG', 10, 2.5, logoW, logoH * 2.4)
  doc.setFontSize(13); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255)
  doc.text('ALLIANCE FORMATURAS', hasLogo ? 10 + logoW + 3 : 10, 11)
  doc.setFontSize(9); doc.setFont('helvetica', 'normal')
  doc.text('Relatório de BV — por centro de custo e festa', 287, 11, { align: 'right' })
  doc.setFontSize(8); doc.setTextColor(100, 100, 120)
  doc.text(`Ordenado por data do evento  |  Emitido em ${emitidoEm}  |  BV total: ${brl(totalGeralBV)}`, 10, 22)

  // ─── Página 1: RESUMO GERAL ─────────────────────────────────────────────────
  doc.setFillColor(...HDR); doc.rect(10, 26, 277, 7, 'F')
  doc.setFontSize(9); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255)
  doc.text('RESUMO GERAL — BV por centro de custo', 13, 31)
  autoTable(doc, {
    startY: 34,
    head: [['Centro de Custo (Instituição — Turma)', 'Eventos', 'Total Pago', 'BV', 'Margem %']],
    body: resumoCentros.map(r => [
      r.centro, String(r.eventos), brl(r.pago), brl(r.bv),
      r.pago > 0 ? `${((r.bv / r.pago) * 100).toFixed(1)}%` : '—',
    ]),
    foot: [[
      'TOTAL', String(totalEventos), brl(totalPagoGeral), brl(totalGeralBV),
      totalPagoGeral > 0 ? `${((totalGeralBV / totalPagoGeral) * 100).toFixed(1)}%` : '—',
    ]],
    theme: 'grid',
    headStyles: { fillColor: [60, 60, 90], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold' },
    bodyStyles: { textColor: [30, 30, 30], fontSize: 8 },
    footStyles: { fillColor: [240, 240, 248], textColor: [30, 30, 30], fontSize: 8.5, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 248, 250] },
    styles: { lineColor: [220, 220, 230], lineWidth: 0.1 },
    margin: { left: 10, right: 10 },
    columnStyles: {
      0: { cellWidth: 137 }, 1: { cellWidth: 25, halign: 'center' },
      2: { cellWidth: 40, halign: 'right' }, 3: { cellWidth: 40, halign: 'right', fontStyle: 'bold' },
      4: { cellWidth: 35, halign: 'right' },
    },
    didParseCell: (d) => {
      if (d.column.index !== 3) return
      if (d.section === 'body') d.cell.styles.textColor = bvColor(resumoCentros[d.row.index].bv)
      else if (d.section === 'foot') d.cell.styles.textColor = bvColor(totalGeralBV)
    },
  })

  // ─── Detalhamento por centro de custo (começa em página nova) ────────────────
  doc.addPage()
  doc.setFillColor(...ACC); doc.rect(0, 0, 297, 10, 'F')
  doc.setFontSize(10); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255)
  doc.text('DETALHAMENTO POR CENTRO DE CUSTO', 13, 7)
  let y = 16
  for (const { centro, ls } of centros) {
    const bvCentro = ls.reduce((s, l) => s + l.bv, 0)
    if (y > 180) { doc.addPage(); y = 14 }
    doc.setFillColor(...HDR); doc.rect(10, y, 277, 7, 'F')
    doc.setFontSize(9); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255)
    doc.text(`CENTRO DE CUSTO: ${centro}`, 13, y + 5)
    doc.setTextColor(...bvColor(bvCentro))
    doc.text(`BV: ${brl(bvCentro)}`, 284, y + 5, { align: 'right' })
    y += 8

    autoTable(doc, {
      startY: y,
      head: [['Data', 'Evento', 'Seção', 'Item', 'Fornecedor', 'V. Cliente', 'Total Pago', 'BV']],
      body: ls.map(l => [
        formatDate(l.o.data), EVENT_TYPE_LABELS[l.o.tipo] || l.o.tipo, l.secao, l.item, l.fornecedor,
        brl(l.vCliente), brl(l.pago), brl(l.bv),
      ]),
      theme: 'grid',
      headStyles: { fillColor: [60, 60, 90], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold' },
      bodyStyles: { textColor: [30, 30, 30], fontSize: 8 },
      alternateRowStyles: { fillColor: [248, 248, 250] },
      styles: { lineColor: [220, 220, 230], lineWidth: 0.1 },
      margin: { left: 10, right: 10 },
      columnStyles: {
        0: { cellWidth: 20 }, 1: { cellWidth: 38 }, 2: { cellWidth: 32 }, 3: { cellWidth: 48 },
        4: { cellWidth: 45 }, 5: { cellWidth: 28, halign: 'right' }, 6: { cellWidth: 28, halign: 'right' },
        7: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
      },
      didParseCell: (d) => {
        if (d.column.index === 7 && d.section === 'body')
          d.cell.styles.textColor = bvColor(ls[d.row.index].bv)
      },
    })
    y = (lastY() || y) + 6
  }

  // Total geral
  if (y > 190) { doc.addPage(); y = 14 }
  doc.setFillColor(240, 240, 248); doc.rect(10, y, 277, 8, 'F')
  doc.setFontSize(10); doc.setFont('helvetica', 'bold'); doc.setTextColor(...bvColor(totalGeralBV))
  doc.text(`BV TOTAL DO PERÍODO: ${brl(totalGeralBV)}`, 284, y + 5.5, { align: 'right' })

  // Rodapé
  const total = doc.getNumberOfPages()
  for (let p = 1; p <= total; p++) {
    doc.setPage(p)
    doc.setFillColor(245, 245, 248); doc.rect(0, 203, 297, 7, 'F')
    doc.setFontSize(7); doc.setFont('helvetica', 'normal'); doc.setTextColor(100, 100, 120)
    doc.text('Alliance Formaturas — Relatório de BV', 10, 207.5)
    doc.text(`Página ${p} de ${total}`, 287, 207.5, { align: 'right' })
  }

  doc.save(`BV_Alliance_${new Date().toISOString().slice(0, 10)}.pdf`)
}
