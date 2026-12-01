// Lê UMA aba da planilha "EVENTOS 2026 - INFORMAÇÕES" (uma aba por baile) e devolve os dados do evento no mesmo
// formato da OS (OsLida), para reaproveitar prévia + mesclagem da "Importar OS".
//
// PURO (sem rede): recebe a grade de células (linhas × colunas, como a API do Sheets devolve) e interpreta.
// As abas NÃO têm layout fixo (linhas mudam de posição, a coluna do lineup às vezes desloca), então lemos por
// RÓTULO e por conteúdo, nunca por célula fixa. Nunca inventa: o que não for achado fica vazio e vira aviso.

import { norm, type OsLida, type OsFornecedor, type OsLineup } from './lerOsPdf'
import { padronizarCaixa } from '../utils/caixa'

export type SituacaoPlanilha = 'aberto' | 'aguardando' | 'fechado'

export interface PlanilhaFornecedor extends OsFornecedor { status: SituacaoPlanilha; obs: string }
export interface PlanilhaLineup extends OsLineup { status: SituacaoPlanilha; obs: string }
export interface PlanilhaIgnorado { servico: string; valor: string; motivo: string }

export interface PlanilhaLida extends Omit<OsLida, 'fornecedores' | 'lineup'> {
  /** só o layout B da planilha traz estes campos; no A fica vazio */
  extras: Partial<Record<'tipo' | 'pagantes' | 'bolsaFolia' | 'dataAdimplencia' | 'vendaDeConvite' | 'linkVenda', string>>
  fornecedores: PlanilhaFornecedor[]
  lineup: PlanilhaLineup[]
  /** linhas da tabela A&B que NÃO viraram fornecedor (descrição/cardápio no lugar do nome etc.) — só informativo */
  ignorados: PlanilhaIgnorado[]
}

export class PlanilhaInvalidaErro extends Error {}

// ───────── utilidades ─────────

const lim = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim()
const sem = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const cel = (row: string[] | undefined, i: number) => (row && i >= 0 ? row[i] ?? '' : '')

/** Planilhas misturam CAIXA ALTA, minúscula e normal. Só mexe se estiver 100% em alta ou 100% em baixa. */
function caixa(s: string): string {
  const t = lim(s)
  if (!/\p{L}/u.test(t)) return t
  if (/^[A-ZÀ-Ú]{2,4}$/.test(t)) return t // sigla de uma palavra só (CSCJ): não vira "Cscj"
  return t === t.toUpperCase() || t === t.toLowerCase() ? padronizarCaixa(t) : t
}

/** "2,452" / "2.452" (milhar) → 2452; "39 mesas" → 39; "R$ 1" etc. Vazio/sem dígito → null. */
export function lerNumero(s: string): number | null {
  const m = s.match(/\d[\d.,]*/)
  if (!m) return null
  const t = m[0].replace(/[.,]+$/, '')
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, ''))
  const n = parseInt(t, 10)
  return Number.isFinite(n) ? n : null
}

const hhmm = (h: string, m?: string) => {
  const hh = Number(h), mm = m ? Number(m) : 0
  if (!(hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59)) return null
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

/** "23:00 a 23:15", "21h as 22h00", "22:30 as 00:00", "00h30 a 01h30" → {inicio, fim}. */
export function lerFaixaHorario(texto: string): { inicio: string; fim: string } | null {
  const t = sem(texto)
  const m = t.match(/(\d{1,2})\s*(?:[:h](\d{2})?)\s*(?:a|as|ate|-)\s*(\d{1,2})\s*(?:[:h](\d{2})?)?/)
  if (!m) return null
  const inicio = hhmm(m[1], m[2]), fim = hhmm(m[3], m[4])
  return inicio && fim ? { inicio, fim } : null
}

const DIAS: Record<string, string> = {
  seg: 'Segunda-feira', ter: 'Terça-feira', qua: 'Quarta-feira', qui: 'Quinta-feira', sex: 'Sexta-feira', sab: 'Sábado', dom: 'Domingo',
}
const DIA_UTC = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab']

function diaDaSemana(texto: string): string {
  const t = sem(texto).replace(/[^a-z]/g, '')
  const k = t.slice(0, 3)
  return /^(segunda|terca|quarta|quinta|sexta|sabado|domingo)/.test(t) ? DIAS[k] ?? '' : ''
}

const REGEX_DATA = /(\d{1,2})\/(\d{1,2})\/(\d{4})/

/** Rótulos que dizem "não há fornecedor aqui" (o valor da coluna é só um aviso/placeholder). */
const SEM_FORNECEDOR = /^(incluso|inclusa|nao( tem| vai ter| vamos fechar| teremos)?|nenhum|pendente|n\/?a|a definir|\?+|-+|—|–)$/

/** B da tabela A&B às vezes traz cardápio/preço/lista de marcas em vez do nome do fornecedor. */
function pareceDescricao(valor: string, servico: string): string | null {
  const t = sem(valor)
  if (/^destilados?$/.test(sem(servico))) return 'destilados listam marcas, não fornecedor'
  if (/r\$|por pessoa|a vontade|com e sem|\bou\b/.test(t)) return 'parece preço/cardápio, não o nome do fornecedor'
  if (valor.length > 40) return 'texto longo demais para ser nome de fornecedor'
  return null
}

function nomeAtracao(s: string): string {
  const t = lim(s)
  if (/^dj\b/i.test(t)) {
    const resto = t.slice(2).trim()
    return `DJ${resto ? ' ' + (resto === resto.toLowerCase() ? padronizarCaixa(resto) : resto) : ''}`
  }
  if (/^[A-ZÀ-Ú0-9]{2,4}$/.test(t)) return t // sigla de banda/DJ (GBR): não vira "Gbr"
  return caixa(t)
}

const ehFechado = (...textos: string[]) => textos.some((x) => /(^|[^a-z])fechad[oa]([^a-z]|$)/.test(sem(x).slice(0, 60)))

// ───────── leitura ─────────

export interface OpcoesLeitura {
  /** ano do evento (do cabeçalho do projeto) — completa datas "21/08" sem ano */
  ano?: number
}

/** Textos que significam "ainda não tem": não devem virar valor do campo. */
const PLACEHOLDER = /^(nao definido|nao definida|a definir|nao tem|nao ha|-+|—|–|\?+)$/

/** Fornecedor: "Contrato ok"/"Fechado" = fechado; "Contrato a assinar" = aguardando assinatura; resto = aberto. */
function situacaoDe(c: string, d: string): SituacaoPlanilha {
  if (ehFechado(c, d) || /contrato ok|assinado/.test(sem(c))) return 'fechado'
  if (/a assinar|aguardando|assinatura/.test(sem(c))) return 'aguardando'
  return 'aberto'
}

const normalizarHorario = (s: string) => lim(s).replace(/\s+[aàá]s\s+/i, ' às ')

export function lerPlanilhaEvento(valores: unknown[][], opcoes: OpcoesLeitura = {}): PlanilhaLida {
  const g: string[][] = valores.map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').replace(/\r/g, '').trim()) : []))
  const avisos: string[] = []
  const col = (r: number, i: number) => lim(cel(g[r], i))
  const rotulo = (r: number) => norm(col(r, 0))

  const achar = (pred: (r: number) => boolean, de = 0, ate = g.length): number => {
    for (let r = de; r < Math.min(ate, g.length); r++) if (pred(r)) return r
    return -1
  }
  /** Valor (coluna B) da primeira linha cujo rótulo (coluna A) satisfaz o teste; '' se não houver. */
  const valorDe = (teste: (rot: string) => boolean, ate = 24): string => {
    const r = achar((i) => teste(rotulo(i)), 0, ate)
    return r >= 0 ? col(r, 1) : ''
  }
  const limpo = (s: string) => (PLACEHOLDER.test(sem(s)) ? '' : s)

  // ── cabeçalho do evento ──
  // Layout A: uma linha "Expominas I 19/12/2026 I Sábado I 23h às 08h".  Layout B: linhas "Data | Dia da semana | Local | Horário …".
  let local = '', data = '', diaSemana = '', horario = '', tematica = ''
  const rCab = achar((r) => REGEX_DATA.test(col(r, 0)) && /\s[I|]\s/.test(col(r, 0)), 0, 8)
  const rDataB = rCab >= 0 ? -1 : achar((r) => rotulo(r) === 'data' && col(r, 1) !== '', 0, 14)
  const layoutB = rDataB >= 0
  if (rCab >= 0) {
    for (const parte of col(rCab, 0).split(/\s+[I|]\s+/).map(lim).filter(Boolean)) {
      const d = parte.match(REGEX_DATA)
      if (d && !data) data = `${d[1].padStart(2, '0')}/${d[2].padStart(2, '0')}/${d[3]}`
      else if (diaDaSemana(parte)) diaSemana = diaSemana || diaDaSemana(parte)
      else if (/\d{1,2}\s*h/i.test(parte)) horario = horario || normalizarHorario(parte)
      else if (!local) local = caixa(parte)
    }
  } else if (layoutB) {
    const bruta = col(rDataB, 1)
    const m = bruta.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/)
    if (m) {
      const ano = m[3] ?? (opcoes.ano ? String(opcoes.ano) : '')
      if (ano) data = `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${ano}`
      else avisos.push(`A data da planilha ("${bruta}") não tem ano e o projeto não tem data do evento para completar — data não importada.`)
    }
    diaSemana = diaDaSemana(valorDe((x) => x === 'diadasemana'))
    local = caixa(limpo(valorDe((x) => x === 'local')))
    const h = valorDe((x) => x === 'horario')
    horario = /\d/.test(h) ? normalizarHorario(h) : ''
    tematica = caixa(limpo(valorDe((x) => x === 'tematica')))
  } else avisos.push('Não achei o cabeçalho do evento (linha "Local I dd/mm/aaaa I Dia I 23h às 05h" ou linhas "Data / Dia da semana / Local").')

  if (data && diaSemana) {
    const [d, m, a] = data.split('/').map(Number)
    const real = DIAS[DIA_UTC[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]]
    if (real && real !== diaSemana) avisos.push(`Dia da semana: a planilha diz "${diaSemana}", mas ${data} cai em ${real}. Confira.`)
  }

  const nomeEvento = rCab !== 0 && g[0] && col(0, 0) && !/^(dados gerais)$/i.test(col(0, 0)) ? caixa(col(0, 0)) : ''

  // ── dados gerais ──
  const num = (re: RegExp): number | null => {
    const r = achar((i) => re.test(rotulo(i)), 0, 24)
    return r >= 0 ? lerNumero(col(r, 1)) : null
  }
  const formandos = num(/^n.{0,2}deformandos$/)
  const convidados = num(/^(n.{0,2}de|totalde)convidados$/)
  const mesas = num(/^n.{0,2}demesas$/)

  // ── layout A: tema na seção Cenografia (linha "Tema") ──
  if (!tematica) {
    const rTema = achar((r) => rotulo(r) === 'tema')
    tematica = rTema >= 0 ? caixa(limpo(col(rTema, 1))) : ''
  }

  // ── campos extras (layout B tem todos; layout A não tem) ──
  const extras: PlanilhaLida['extras'] = {}
  if (layoutB) {
    const poe = (campo: keyof PlanilhaLida['extras'], v: string) => { if (v) extras[campo] = v }
    poe('tipo', caixa(limpo(valorDe((x) => x === 'preevento'))))
    poe('pagantes', valorDe((x) => /^n.{0,2}deformandospagantes$/.test(x)))
    poe('bolsaFolia', valorDe((x) => x.startsWith('bolsafolia')))
    poe('dataAdimplencia', valorDe((x) => x === 'dataparaadimplencia' || x === 'dataadimplencia'))
    poe('vendaDeConvite', valorDe((x) => x === 'vendadeconvite'))
    const link = valorDe((x) => x === 'linkdevenda')
    if (/^https?:\/\//i.test(link)) extras.linkVenda = link
  }

  // ── produção: bloco "PARTE DA PRODUÇÃO NÃO MEXER" — S na coluna "Fechado" = atração fechada ──
  const fechadasProducao = new Set<string>()
  const rProd = achar((r) => rotulo(r).startsWith('partedaproducao'))
  if (rProd >= 0) {
    for (let r = rProd + 1; r < g.length; r++) {
      if (/^s(im)?$/i.test(col(r, 1))) fechadasProducao.add(norm(col(r, 0)))
    }
  }

  // ── fornecedores ──
  // Layout A: cabeçalho = linha onde a coluna B diz "Fornecedor".  Layout B: linha "Fornecedores", sem cabeçalho.
  const fornecedores: PlanilhaFornecedor[] = []
  const ignorados: PlanilhaIgnorado[] = []
  const rFornA = achar((r) => norm(col(r, 1)) === 'fornecedor')
  const rForn = rFornA >= 0 ? rFornA : achar((r) => rotulo(r) === 'fornecedores')
  const rArtistico = achar((r) => rotulo(r).startsWith('artistic'), Math.max(rForn, 0))
  const rCabLine = achar((r) => {
    const c = (g[r] ?? []).map(norm)
    return c.includes('horario') && (c.includes('artista') || c.includes('atracao'))
  }, Math.max(rForn, 0))
  const rLine = rCabLine >= 0 ? rCabLine : rArtistico // layout B não tem cabeçalho: os horários vêm logo após "Artístico"
  if (rForn < 0) avisos.push('Não achei a tabela de fornecedores (A&B).')
  else {
    for (let r = rForn + 1; r < g.length; r++) {
      if (rotulo(r).startsWith('artistic') || r === rLine) break
      const servicoBruto = col(r, 0), b = col(r, 1)
      if (!servicoBruto && !b) continue
      if (!servicoBruto) { ignorados.push({ servico: '(continuação da linha acima)', valor: b, motivo: 'sem o nome do serviço na coluna A' }); continue }
      if (!b || SEM_FORNECEDOR.test(sem(b))) continue // sem fornecedor definido: nada a importar
      const servico = caixa(servicoBruto)
      const motivo = pareceDescricao(b, servico)
      if (motivo) { ignorados.push({ servico, valor: b.length > 90 ? b.slice(0, 90) + '…' : b, motivo }); continue }
      const c = col(r, 2), d = col(r, 3), e = col(r, 4)
      fornecedores.push({
        nome: caixa(b), servico, contato: '', telefone: '', chegada: '',
        status: situacaoDe(c, d),
        obs: [c, d, e].filter(Boolean).join(' · ').slice(0, 160),
      })
    }
  }

  // ── lineup: os dados são achados por conteúdo (a coluna do horário/artista às vezes desloca) ──
  const lineup: PlanilhaLineup[] = []
  const semAtracao: string[] = []
  if (rLine < 0) avisos.push('Não achei o lineup (linha "Artístico" ou cabeçalho "HORÁRIO / ARTISTA").')
  else {
    for (let r = rLine + 1; r < g.length; r++) {
      const linha = g[r] ?? []
      const ti = linha.findIndex((x) => lerFaixaHorario(x) !== null)
      if (ti < 0) {
        if (lineup.length > 0 || semAtracao.length > 0 || linha.some(Boolean)) break // acabou a tabela
        continue
      }
      const faixa = lerFaixaHorario(linha[ti])!
      const resto = linha.slice(ti + 1).map(lim)
      const ai = resto.findIndex((x) => x && !/^R\$|^\d+[.,]\d{2}$/.test(x))
      if (ai < 0) { semAtracao.push(`${faixa.inicio}–${faixa.fim}`); continue }
      const atracao = nomeAtracao(resto[ai])
      const obs = resto.slice(ai + 1).filter(Boolean).join(' · ')
      const fechada = ehFechado(obs) || fechadasProducao.has(norm(resto[ai]))
      lineup.push({ atracao, inicio: faixa.inicio, fim: faixa.fim, status: fechada ? 'fechado' : 'aberto', obs })
    }
    if (semAtracao.length) avisos.push(`${semAtracao.length} horário(s) do lineup sem atração definida foram ignorados (${semAtracao.join(', ')}).`)
    if (lineup.length === 0) avisos.push('O lineup está vazio.')
  }

  const temConteudo = rCab >= 0 || (layoutB && (formandos != null || convidados != null)) || fornecedores.length > 0 || lineup.length > 0
  if (!temConteudo) throw new PlanilhaInvalidaErro('Esta aba não parece uma aba de evento (não achei cabeçalho, fornecedores nem lineup).')

  if (ignorados.length) avisos.push(`${ignorados.length} linha(s) da tabela de fornecedores não viraram fornecedor (veja abaixo).`)
  if (!formandos && !convidados) avisos.push('Não achei "N° de formandos" / "Total de convidados" nos dados gerais.')

  return {
    numeroOs: '', versao: null, nomeEvento, tematica, data, diaSemana, horario, local,
    formandos, convidados, mesas, fornecedores, lineup, avisos, ignorados, extras,
  }
}

// ───────── campos que não existem na OS (só no layout B da planilha) ─────────

export type CampoExtra = 'tipo' | 'pagantes' | 'bolsaFolia' | 'dataAdimplencia' | 'vendaDeConvite' | 'linkVenda'
const ROTULOS_EXTRAS: [CampoExtra, string][] = [
  ['tipo', 'Tipo (pré-evento)'], ['pagantes', 'Pagantes'], ['bolsaFolia', 'Bolsa Folia'],
  ['dataAdimplencia', 'Adimplência'], ['vendaDeConvite', 'Venda de Convite'], ['linkVenda', 'Link de venda'],
]

export interface PropostaExtra { campo: CampoExtra; rotulo: string; atual: string; novo: string; aplicarPadrao: boolean }

/** Mesma regra dos campos da OS: só propõe o que difere; marcado de início apenas se o campo está vazio. */
export function propostaExtras(info: { [k in CampoExtra]?: string | null }, lida: Pick<PlanilhaLida, 'extras'>): PropostaExtra[] {
  const out: PropostaExtra[] = []
  for (const [campo, rotulo] of ROTULOS_EXTRAS) {
    const novo = (lida.extras[campo] ?? '').trim()
    const atual = String(info[campo] ?? '').trim()
    if (!novo || novo === atual) continue
    out.push({ campo, rotulo, atual, novo, aplicarPadrao: atual === '' })
  }
  return out
}
