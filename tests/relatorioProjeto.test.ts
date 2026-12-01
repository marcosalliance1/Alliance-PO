// Rodar: node --import ./tests/ts-resolver.mjs --test tests/*.test.ts
// Relatório PDF do projeto (Financeiro): conta = receita realizada (só LIQUIDADO) − despesas (CAP + tarifas), igual ao card Resultado Caixa.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calcularRelatorioProjeto, montarRelatorioProjeto } from '../src/lib/gerarRelatorioProjeto.ts'

const rec = (centro: string, conta: string, v: number, situacao: 'LIQUIDADO' | 'ATIVO', comp = '2026-03-10', venc = '2026-03-10') => ({
  desc_conta_gerencial: conta, fantasia_cliente_fornecedor: '', desc_centro_custo: centro, d_vencimento: venc, d_liquidacao: situacao === 'LIQUIDADO' ? comp : null,
  d_competencia: comp, v_original: v, v_lancamento: v, tipo: 'RECEITA' as const, situacao,
})
const tarifa = (centro: string, v: number, comp = '2025-05-02') => ({ ...rec(centro, 'TARIFAS BANCARIAS', v, 'LIQUIDADO', comp), tipo: 'DESPESA' as const })
const tit = (centro: string, conta: string, forn: string, v: number, situacao: string, comp = '2026-02-01') => ({
  fantasia_fornecedor: forn, desc_conta_gerencial: conta, desc_centro_custo: centro, d_vencimento: comp, d_competencia: comp, v_titulo: v, situacao, portador: '', dias_atraso: 0,
})

const BOL: any[] = [
  rec('UNIFENAS 42 2029', '[ALLIANCE] PARCELA DE CONTRATOS / EVENTOS', 1000, 'LIQUIDADO'),
  rec('UNIFENAS 42 2029', '[ALLIANCE] PARCELA DE CONTRATOS / EVENTOS', 500, 'LIQUIDADO', '2025-08-01'),
  rec('UNIFENAS 42 2029', '[ALLIANCE] PARCELA DE CONTRATOS / EVENTOS', 4000, 'ATIVO', '2025-01-01', '2025-01-01'), // título em aberto: fora da conta
  rec('UNIFENAS 42 2029', 'ISS PRINCIPAL', 50, 'LIQUIDADO'),
  tarifa('UNIFENAS 42 2029', 20),
  rec('OUTRO 1 2030', '[ALLIANCE] PARCELA DE CONTRATOS / EVENTOS', 9999, 'LIQUIDADO'),
]
const CAP: any[] = [
  tit('UNIFENAS 42 2029', 'BUFFET BAILE', 'BRAVO', 600, 'LIQUIDADO'),
  tit('UNIFENAS 42 2029', 'BUFFET BAILE', 'BRAVO', 100, 'ATIVO'),
  tit('UNIFENAS 42 2029', 'FESTA 1/6', 'ALLIANCE', 200, 'LIQUIDADO', '2025-06-01'),
  tit('OUTRO 1 2030', 'BUFFET BAILE', 'BRAVO', 7777, 'LIQUIDADO'),
]

test('caminho feliz — receita só liquidada, despesa = CAP + tarifas, em aberto separado', () => {
  const r = calcularRelatorioProjeto(BOL, CAP, 'unifenas 42')
  assert.deepEqual(r.projetos, ['UNIFENAS 42 2029'])
  assert.equal(r.receitaRealizada, 1550)               // 1000 + 500 + 50 (o ATIVO de 4000 fica fora)
  assert.equal(r.receitaAberta, 4000)
  assert.equal(r.receitaAbertaQtd, 1)
  assert.deepEqual(r.maiorAberto, { valor: 4000, venc: '2025-01-01' })
  assert.equal(r.despesaTotal, 920)                    // 600 + 100 + 200 + tarifa 20
  assert.equal(r.despesaPaga, 820)
  assert.equal(r.despesaAberta, 100)
  assert.equal(r.resultado, 630)
  assert.ok(Math.abs(r.margem - (630 / 1550) * 100) < 1e-9)
  assert.equal(r.despesasPorConta[0].conta, 'BUFFET BAILE')
  assert.equal(r.despesasPorConta[0].total, 700)
  assert.equal(r.fornecedores[0].nome, 'BRAVO')
  assert.equal(r.fornecedores.find((f) => f.nome === 'Bancos (tarifas)')?.total, 20)
  assert.deepEqual(r.porAno.map((a) => a.ano), ['2025', '2026'])
})

test('falha — filtro sem resultado: zeros, sem NaN, PDF ainda monta', () => {
  const r = calcularRelatorioProjeto(BOL, CAP, 'zzzz inexistente')
  assert.equal(r.receitaRealizada, 0)
  assert.equal(r.despesaTotal, 0)
  assert.equal(r.margem, 0)
  assert.equal(r.periodo, null)
  assert.deepEqual(r.projetos, [])
  const doc = montarRelatorioProjeto(BOL, CAP, 'zzzz inexistente')
  assert.ok(doc.getNumberOfPages() >= 2)
})

test('falha — projeto só com despesa: margem 0 (sem dividir por zero) e resultado negativo', () => {
  const r = calcularRelatorioProjeto([], [tit('SO DESPESA 1', 'FESTA', 'X', 300, 'LIQUIDADO')], 'so despesa')
  assert.equal(r.receitaRealizada, 0)
  assert.equal(r.resultado, -300)
  assert.equal(r.margem, 0)
  assert.ok(Number.isFinite(r.margem))
  assert.ok(montarRelatorioProjeto([], [tit('SO DESPESA 1', 'FESTA', 'X', 300, 'LIQUIDADO')], 'so despesa').getNumberOfPages() >= 2)
})

test('filtro que casa vários projetos lista todos; PDF de dados reais-like sai com cabeçalho %PDF', () => {
  const r = calcularRelatorioProjeto(BOL, CAP, '')
  assert.equal(r.projetos.length, 2)
  assert.equal(r.receitaRealizada, 1550 + 9999)
  const doc = montarRelatorioProjeto(BOL, CAP, 'unifenas 42', { atualizadoEm: 'há 2h' })
  const bytes = new Uint8Array(doc.output('arraybuffer'))
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), '%PDF')
})
