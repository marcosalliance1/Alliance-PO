import { test } from 'node:test'
import assert from 'node:assert/strict'
import { divisorPorFormando, calcTotaisSecao } from '../src/utils/calculos'

test('usa adesões previstas quando preenchida (igual à P.O.: TAP!F8)', () => {
  assert.equal(divisorPorFormando({ qtdFormandos: 67, adesoesPrevistas: 27 }), 27)
})

test('fallback: adesões previstas 0/vazia/NaN → total de alunos', () => {
  assert.equal(divisorPorFormando({ qtdFormandos: 67, adesoesPrevistas: 0 }), 67)
  assert.equal(divisorPorFormando({ qtdFormandos: 67, adesoesPrevistas: null }), 67)
  assert.equal(divisorPorFormando({ qtdFormandos: 67 }), 67)
  assert.equal(divisorPorFormando({ qtdFormandos: 67, adesoesPrevistas: NaN }), 67)
})

test('tudo vazio ou negativo → 1 (sem divisão por zero)', () => {
  assert.equal(divisorPorFormando({ qtdFormandos: 0, adesoesPrevistas: 0 }), 1)
  assert.equal(divisorPorFormando({}), 1)
  assert.equal(divisorPorFormando({ qtdFormandos: -5, adesoesPrevistas: -2 }), 1)
})

test('custo por formando da seção divide pelo divisor', () => {
  const secao = { id: 's', numero: '2.8', nome: 'X', itens: [
    { id: 'a', codigo: '2.8.1', subcategoria: 'Custo Projeto', valorOrcado: 4810.24, valorContratado: 5456.72 },
  ] } as any
  const t = calcTotaisSecao(secao, divisorPorFormando({ qtdFormandos: 67, adesoesPrevistas: 27 }))
  assert.equal(Math.round(t.custoPorFormandoOrcado * 100) / 100, 178.16)
  assert.equal(Math.round(t.custoPorFormandoContratado * 100) / 100, 202.1)
})
