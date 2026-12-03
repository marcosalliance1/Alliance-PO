// Rodar: node --import ./tests/ts-resolver.mjs --test tests/*.test.ts
// Cabeçalho de grupo (item mãe) COM Sub Categoria preenchida não pode entrar no subtotal junto com as filhas.
// Dados reais (03/12/2026) da seção 2.8 do BALÃO VERMELHO 2026 — a planilha dá Orçado 4.810,24 e Contratado 5.456,72.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ehLinhaSomaDasSeguintes } from '../src/utils/linhaSoma.ts'
import { filtrarItensCalculo, calcTotaisSecao } from '../src/utils/calculos.ts'

const L = (sub: string, item: string, status: string, qo: number, uo: number, vo: number, qc: number, uc: number, vc: number): any => ({
  id: sub + item, codigo: '', subcategoria: sub, item, status, qtdeOrcada: qo, valorUnitarioOrcado: uo, valorOrcado: vo,
  qtdeContratada: qc, valorUnitarioContratado: uc, valorContratado: vc, totalAtual: 0, totalProjetado: 0, valorPago: 0, faltaPagar: 0,
})

const BALAO_28 = [
  L('Contabilidade / Mês', '', 'orçar', 0, 0, 0, 0, 0, 0),
  L('Custas Boletos (nº formandos x meses)', '', 'fechado', 216, 3.5, 756, 1, 2579.46, 2579.46),
  L('Comissões projeto', '', 'orçar', 0, 0, 1750.45, 0, 0, 1732.08), // ← mãe: soma das 5 linhas de baixo
  L('Comissão Comercial - C1', 'Bernardo Lenti', 'fechado', 1, 905.01, 905.01, 1, 905.01, 905.01),
  L('Comissão Comercial - C2', '', 'orçar', 0, 0, 0, 0, 0, 0),
  L('Comissão Atendimento - A1', 'Luna', 'fechado', 1, 255.83, 255.83, 1, 255.83, 255.83),
  L('Comissão Atendimento - A2', 'Julia', 'fechado', 1, 271.24, 271.24, 1, 271.24, 271.24),
  L('Comissão Atendimento - A3', '', 'orçar', 0, 0, 0, 0, 0, 0),
  L('Comissão Marketing - M1', '', 'orçar', 0, 0, 0, 0, 0, 0),
  L('Comissão Marketing - M2', 'Bernardo Colen', 'fechado', 1, 300, 300, 1, 300, 300),
  L('Comissão Marketing - M3', '', 'orçar', 0, 0, 0, 0, 0, 0),
  L('Comissão P&D - Marcos', 'Marcos Vieira', 'orçar', 1, 18.37, 18.37, 0, 0, 0),
  L('Kit Turma (Caneca e tirante)', 'Gumege', 'fechado', 0, 810, 0, 1, 700.36, 700.36),
  L('Contribuição Cesta Basica', 'Marcos Vieira', 'fechado', 1, 3.79, 3.79, 1, 3.79, 3.79),
  L('Custos reunião', 'Cartão de Crédito', 'fechado', 1, 1000, 1000, 1, 441.03, 441.03),
  L('Live', '', 'orçar', 0, 0, 0, 0, 0, 0),
  L('Uber Projeto', '', 'estimado', 1, 300, 300, 0, 0, 0),
  L('ISS - Projeto', '', 'estimado', 1, 1000, 1000, 0, 0, 0),
]

test('caminho feliz — Balão Vermelho 2.8: subtotal igual à planilha (mãe "Comissões projeto" fora da soma)', () => {
  assert.equal(ehLinhaSomaDasSeguintes(BALAO_28, 2), true)
  const t = calcTotaisSecao({ id: 's', numero: '2.8', nome: 'CUSTOS ADMINISTRATIVOS', itens: BALAO_28 } as any, 27)
  assert.ok(Math.abs(t.totalOrcado - 4810.24) < 0.005, String(t.totalOrcado))
  assert.ok(Math.abs(t.totalContratado - 5456.72) < 0.005, String(t.totalContratado))
  assert.equal(filtrarItensCalculo(BALAO_28).some((i) => i.subcategoria === 'Comissões projeto'), false)
  // as filhas continuam todas na conta
  assert.equal(filtrarItensCalculo(BALAO_28).filter((i) => /^Comissão/.test(i.subcategoria)).length, 9) // C1, C2, A1–A3, M1–M3 e P&D
})

test('outros casos reais: "Custo Rifas" (UNIFENAS 45) e "Dia D" (MAGNUM 2025) saem da soma', () => {
  const rifas = [L('Despesa Fee', 'Custo Uber', 'fechado', 1, 208.86, 208.86, 1, 208.86, 208.86),
    L('Despesa Fee', 'Custo Rifas', 'orçar', 0, 0, 940, 0, 0, 940),
    L('Despesa Fee', 'Rifa 1', 'fechado', 1, 500, 500, 1, 500, 500),
    L('Despesa Fee', 'Rifa 2', 'fechado', 1, 440, 440, 1, 440, 440)]
  assert.deepEqual(rifas.map((_, i) => ehLinhaSomaDasSeguintes(rifas, i)), [false, true, false, false])
  const diaD = [L('A&B', 'Dia D', 'orçar', 1, 0, 4036, 0, 0, 4036),
    L('A&B', 'Som/Luz', 'fechado', 1, 550, 550, 1, 550, 550), L('A&B', 'Açai', 'fechado', 1, 1296, 1296, 1, 1296, 1296),
    L('A&B', 'Brinquedos', 'fechado', 1, 1890, 1890, 1, 1890, 1890), L('A&B', 'DJ', 'fechado', 1, 300, 300, 1, 300, 300)]
  assert.equal(ehLinhaSomaDasSeguintes(diaD, 0), true)
})

test('falha — linha com orçado = qtde × unitário NÃO é mãe, mesmo se o contratado bater com a soma (Drinkeria Insumos)', () => {
  const itens = [L('DRINKERIA - INSUMOS', '', 'estimado', 197, 55, 10835, 0, 10.69, 2106.6),
    L('GIN', '', 'fechado', 10, 90.89, 908.87, 10, 90.89, 908.87), L('VODKA', '', 'fechado', 8, 66.91, 535.29, 8, 66.91, 535.29),
    L('WHISKY', '', 'fechado', 7, 94.64, 662.45, 7, 94.64, 662.45)]
  assert.equal(ehLinhaSomaDasSeguintes(itens, 0), false)
})

test('falha — valor digitado à mão sem bater com as de baixo, e "soma" de uma linha só, continuam na conta', () => {
  const manual = [L('Uber', '', 'estimado', 0, 0, 500, 0, 0, 0), L('X', '', 'fechado', 1, 200, 200, 1, 200, 200), L('Y', '', 'fechado', 1, 250, 250, 1, 250, 250)]
  assert.equal(ehLinhaSomaDasSeguintes(manual, 0), false)
  const umaSo = [L('Reembolso', '', 'fechado', 0, 0, 300, 0, 0, 300), L('Outro', '', 'fechado', 1, 300, 300, 1, 300, 300)]
  assert.equal(ehLinhaSomaDasSeguintes(umaSo, 0), false) // precisa de pelo menos 2 filhas com valor
  const ultima = [L('A', '', 'fechado', 1, 10, 10, 1, 10, 10), L('Fim', '', 'orçar', 0, 0, 10, 0, 0, 10)]
  assert.equal(ehLinhaSomaDasSeguintes(ultima, 1), false) // última linha: não há o que somar
})

test('falha — linha zerada / campos ausentes não quebram e não são mãe', () => {
  assert.equal(ehLinhaSomaDasSeguintes([{}, {}], 0), false)
  assert.equal(ehLinhaSomaDasSeguintes([{ valorOrcado: Number.NaN }], 0), false)
})
