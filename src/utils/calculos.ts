import type { ItemCusto, SecaoCusto, Projeto, TotaisSecao, ResumoProjeto, Receitas, ReceitaLinha } from '../types'
import { ehLinhaSomaDasSeguintes } from './linhaSoma'

export function calcValorProjetado(valorUnitarioAtual: number, ipca: number, parcelas: number): number {
  const safeIpca = (ipca == null || isNaN(ipca)) ? 0 : ipca
  // parcelas está em meses; ipca é taxa anual decimal (ex: 0.0594 = 5,94% a.a.)
  const safeParcelas = (parcelas == null || isNaN(parcelas) || parcelas <= 0) ? 12 : parcelas
  return valorUnitarioAtual * Math.pow(1 + safeIpca, safeParcelas / 12)
}

export function calcItemTotais(item: ItemCusto, ipca: number, parcelas: number): Partial<ItemCusto> {
  const totalAtual = item.qtdeVendida * item.valorUnitarioAtual
  const valorProjetado = calcValorProjetado(item.valorUnitarioAtual, ipca, parcelas)
  const totalProjetado = item.qtdeVendida * valorProjetado
  const valorOrcado = item.qtdeOrcada * item.valorUnitarioOrcado
  const valorContratado = item.qtdeContratada * item.valorUnitarioContratado
  const faltaPagar = item.valorFinal - item.valorPago
  return { totalAtual, valorProjetado, totalProjetado, valorOrcado, valorContratado, faltaPagar }
}

/**
 * Retorna true se o item é uma linha agrupadora (pai com filhas).
 * Detecta pelo código hierárquico: "2.7.23" é pai de "2.7.23.1".
 */
function isLinhaAgrupadora(item: ItemCusto, todosItens: ItemCusto[]): boolean {
  const cod = item.codigo?.trim()
  if (!cod) return false
  const prefix = cod + '.'
  return todosItens.some((other) => other.id !== item.id && (other.codigo ?? '').startsWith(prefix))
}

/**
 * Filtra itens para cálculos financeiros:
 * - Exclui linhas com status === 'N/A' (itens cancelados/riscados em vermelho)
 * - Exclui linhas agrupadoras (subtotais automáticos que somam as filhas)
 * - Exclui linhas de somatório pai (Sub Cat. vazia — linha pai que agrega filhas)
 * - Exclui cabeçalho de grupo com Sub Cat. preenchida cujo valor é a soma das linhas de baixo (ver linhaSoma.ts)
 */
export function filtrarItensCalculo(itens: ItemCusto[]): ItemCusto[] {
  return itens.filter(
    (item, idx) =>
      item.status !== 'N/A' &&
      !isLinhaAgrupadora(item, itens) &&
      (item.subcategoria?.trim() ?? '') !== '' &&
      !ehLinhaSomaDasSeguintes(itens, idx),
  )
}

/**
 * Projeção da P.O. para a VISÃO DO CLIENTE (Portal). Remove as linhas internas
 * "Despesa Fee" — fee/comissão/margem da Alliance, custo interno que não afeta a
 * saúde financeira do projeto do cliente. Mantém todo o resto dos custos.
 * Ver SPEC_PORTAL_CLIENTE_PO.md, regra #1.
 */
export function projetoVisaoCliente(projeto: Projeto): Projeto {
  return {
    ...projeto,
    secoes: projeto.secoes.map((s) => ({
      ...s,
      itens: s.itens.filter(
        (i) => (i.subcategoria?.trim().toLowerCase() ?? '') !== 'despesa fee',
      ),
    })),
  }
}

/**
 * Divisor do "Custo por formando". A P.O. (planilha) divide por ADESÕES PREVISTAS
 * ('0. TAP - TERMO ABERTURA'!F8), não pelo total de alunos da turma.
 * Fallback: total de alunos quando adesões previstas não está preenchida.
 */
export function divisorPorFormando(tap: { qtdFormandos?: number | null; adesoesPrevistas?: number | null }): number {
  const ad = Number(tap?.adesoesPrevistas)
  if (Number.isFinite(ad) && ad > 0) return ad
  const qf = Number(tap?.qtdFormandos)
  return Number.isFinite(qf) && qf > 0 ? qf : 1
}

export function calcTotaisSecao(secao: SecaoCusto, qtdFormandos: number): TotaisSecao {
  const itens = filtrarItensCalculo(secao.itens)
  const totalVendido = itens.reduce((s, i) => s + (i.totalAtual ?? 0), 0)
  const totalProjetado = itens.reduce((s, i) => s + (i.totalProjetado ?? 0), 0)
  const totalOrcado = itens.reduce((s, i) => s + (i.valorOrcado ?? 0), 0)
  const totalContratado = itens.reduce((s, i) => s + (i.valorContratado ?? 0), 0)
  const totalPago = itens.reduce((s, i) => s + (i.valorPago ?? 0), 0)
  const totalFaltaPagar = itens.reduce((s, i) => s + (i.faltaPagar ?? 0), 0)
  const qf = qtdFormandos || 1
  return {
    totalVendido, totalProjetado, totalOrcado, totalContratado, totalPago, totalFaltaPagar,
    custoPorFormandoVendido: totalVendido / qf,
    custoPorFormandoOrcado: totalOrcado / qf,
    custoPorFormandoContratado: totalContratado / qf,
  }
}

function somarLinhas(r: Receitas): { vendido: number; orcado: number; contratado: number; pago: number; faltaPagar: number } {
  return Object.values(r).reduce(
    (acc, l) => {
      acc.vendido += l.vendido
      acc.orcado += l.orcado
      acc.contratado += l.contratado
      acc.pago += l.pago
      acc.faltaPagar += l.faltaPagar !== 0 ? l.faltaPagar : (l.contratado - l.pago)
      return acc
    },
    { vendido: 0, orcado: 0, contratado: 0, pago: 0, faltaPagar: 0 },
  )
}

export function calcReceitaBaile(r: Receitas): number {
  return Object.values(r).reduce((s, l) => s + l.vendido, 0)
}

export function calcResumoProjeto(projeto: Projeto): ResumoProjeto {
  const r = projeto.receitas
  const qf = divisorPorFormando(projeto.tap)

  const receitas = Object.entries(r).map(([key, l]) => ({
    descricao: key,
    vendido: l.vendido,
    orcado: l.orcado,
    contratado: l.contratado,
    pago: l.pago,
    faltaPagar: l.faltaPagar !== 0 ? l.faltaPagar : (l.contratado - l.pago),
  }))

  const totReceitaBaile = somarLinhas(r)
  const receitaBaile = { descricao: 'RECEITA BAILE', ...totReceitaBaile }

  const custos = projeto.secoes.map((secao) => {
    const t = calcTotaisSecao(secao, qf)
    return {
      secaoId: secao.id,
      nome: `${secao.numero} ${secao.nome}`,
      vendido: t.totalVendido,
      projetado: t.totalProjetado,
      orcado: t.totalOrcado,
      contratado: t.totalContratado,
      pago: t.totalPago,
      faltaPagar: t.totalFaltaPagar,
    }
  })

  const custoTotal = custos.reduce(
    (acc, c) => ({
      vendido: acc.vendido + c.vendido,
      projetado: acc.projetado + c.projetado,
      orcado: acc.orcado + c.orcado,
      contratado: acc.contratado + c.contratado,
      pago: acc.pago + c.pago,
      faltaPagar: acc.faltaPagar + c.faltaPagar,
    }),
    { vendido: 0, projetado: 0, orcado: 0, contratado: 0, pago: 0, faltaPagar: 0 },
  )

  for (const ca of projeto.custosAdicionais ?? []) {
    custoTotal.vendido += ca.vendido
    custoTotal.orcado += ca.orcado
    custoTotal.contratado += ca.contratado
    custoTotal.pago += ca.pago
    custoTotal.faltaPagar += ca.contratado - ca.pago
  }

  const margem = {
    vendido: totReceitaBaile.vendido - custoTotal.vendido,
    orcado: totReceitaBaile.orcado - custoTotal.orcado,
    contratado: totReceitaBaile.contratado - custoTotal.contratado,
    pago: totReceitaBaile.pago - custoTotal.pago,
    faltaPagar: totReceitaBaile.faltaPagar - custoTotal.faltaPagar,
  }

  return { receitas, receitaBaile, custos, custoTotal, margem }
}

export function calcPercentFechados(projeto: Projeto): number {
  let total = 0
  let fechados = 0
  for (const secao of projeto.secoes) {
    for (const item of secao.itens) {
      total++
      if (item.status === 'fechado') fechados++
    }
  }
  return total === 0 ? 0 : fechados / total
}

// ── Helpers de inicialização e migração ──────────────────────────────────────

export function emptyLinha(): ReceitaLinha {
  return { vendido: 0, orcado: 0, contratado: 0, pago: 0, faltaPagar: 0 }
}

const DEFAULT_RECEITA_LABELS = [
  'Faturamento Adesões',
  'Vendas Convites Extras',
  'Vendas Mesas Extras',
  'Arrecadação Extra',
  'Receita Vendas Baile',
  'Outros',
  'Receita Rescisões',
]

// Mapa de chaves legadas (camelCase) para rótulos legíveis
const OLD_KEY_LABELS: Record<string, string> = {
  faturamentoAdesoes:    'Faturamento Adesões',
  vendasConvitesExtras:  'Vendas Convites Extras',
  vendasMesasExtras:     'Vendas Mesas Extras',
  arrecadacaoExtra:      'Arrecadação Extra',
  receitaVendasBaile:    'Receita Vendas Baile',
  outros:                'Outros',
  receitaRescisoes:      'Receita Rescisões',
}

export function emptyReceitas(): Receitas {
  return Object.fromEntries(DEFAULT_RECEITA_LABELS.map(k => [k, emptyLinha()]))
}

// Converte formato legado (camelCase / number) para Record<label, ReceitaLinha>
export function migrateReceitas(raw: unknown): Receitas {
  if (!raw || typeof raw !== 'object') return emptyReceitas()
  const obj = raw as Record<string, unknown>

  function toLinha(val: unknown): ReceitaLinha {
    if (typeof val === 'number') return { vendido: val, orcado: 0, contratado: 0, pago: 0, faltaPagar: 0 }
    if (val && typeof val === 'object') {
      const v = val as Partial<ReceitaLinha>
      return {
        vendido:    v.vendido    ?? 0,
        orcado:     v.orcado     ?? 0,
        contratado: v.contratado ?? 0,
        pago:       v.pago       ?? 0,
        faltaPagar: v.faltaPagar ?? 0,
      }
    }
    return emptyLinha()
  }

  const result: Receitas = {}
  for (const [k, v] of Object.entries(obj)) {
    const label = OLD_KEY_LABELS[k] ?? k  // traduz chave legada; mantém rótulos novos
    result[label] = toLinha(v)
  }
  // Garante que as chaves padrão existam (sem sobrescrever valores migrados)
  for (const label of DEFAULT_RECEITA_LABELS) {
    if (!(label in result)) result[label] = emptyLinha()
  }
  return result
}
