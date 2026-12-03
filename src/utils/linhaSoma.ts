// Linha-mãe "disfarçada": cabeçalho de grupo da P.O. cujo valor é =SOMA(das linhas de baixo), mas que veio
// da planilha COM Sub Categoria preenchida (ex.: "Comissões projeto" no Balão Vermelho, "Custo Rifas" na
// UNIFENAS 45, "Dia D" na MAGNUM 2025). A regra antiga (Sub Categoria vazia / código pai "2.7.23" → "2.7.23.1")
// não pega esses casos e o subtotal somava o grupo duas vezes (a mãe + as filhas).
//
// Critério (conservador — na dúvida, a linha CONTINUA na conta):
//   para Orçado e Contratado, olhando a própria linha:
//     - valor 0                         → neutro
//     - valor = qtde × unitário         → é valor da própria linha (NÃO é mãe)
//     - valor ≠ qtde × unitário e igual à soma das linhas seguintes (≥ 2 com valor) → soma das filhas
//     - qualquer outro caso             → valor digitado à mão (NÃO é mãe)
//   É mãe só se pelo menos uma coluna for "soma das filhas" e nenhuma coluna contradisser.
// Puro (sem imports) para valer igual no app, nos relatórios e nos scripts.

export interface ValoresLinhaSoma {
  qtdeOrcada?: number | null
  valorUnitarioOrcado?: number | null
  valorOrcado?: number | null
  qtdeContratada?: number | null
  valorUnitarioContratado?: number | null
  valorContratado?: number | null
}

const TOL = 0.02
const n0 = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0)

type Veredito = 'vazio' | 'propria' | 'soma' | 'manual'

function coluna(itens: ValoresLinhaSoma[], idx: number, valor: 'valorOrcado' | 'valorContratado', qtd: 'qtdeOrcada' | 'qtdeContratada', unit: 'valorUnitarioOrcado' | 'valorUnitarioContratado'): Veredito {
  const linha = itens[idx]
  const v = n0(linha[valor])
  if (Math.abs(v) < TOL) return 'vazio'
  if (Math.abs(v - n0(linha[qtd]) * n0(linha[unit])) <= TOL) return 'propria'
  let soma = 0, comValor = 0
  for (let j = idx + 1; j < itens.length; j++) {
    const x = n0(itens[j][valor])
    soma += x
    if (Math.abs(x) >= TOL) comValor++
    if (comValor >= 2 && Math.abs(soma - v) <= TOL) return 'soma'
    if (v > 0 && soma > v + TOL) break
  }
  return 'manual'
}

/** true se a linha `idx` é um cabeçalho de grupo cujo valor é a soma das linhas logo abaixo (não deve entrar nos totais). */
export function ehLinhaSomaDasSeguintes(itens: ValoresLinhaSoma[], idx: number): boolean {
  const o = coluna(itens, idx, 'valorOrcado', 'qtdeOrcada', 'valorUnitarioOrcado')
  const c = coluna(itens, idx, 'valorContratado', 'qtdeContratada', 'valorUnitarioContratado')
  if (o === 'propria' || o === 'manual' || c === 'propria' || c === 'manual') return false
  return o === 'soma' || c === 'soma'
}
