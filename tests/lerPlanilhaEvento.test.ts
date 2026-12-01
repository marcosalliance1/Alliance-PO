// Rodar: node --import ./tests/ts-resolver.mjs --test tests/*.test.ts
// Leitura da aba do evento na planilha "EVENTOS 2026 - INFORMAÇÕES". As grades abaixo reproduzem o layout REAL
// de abas diferentes (linhas em posições diferentes, coluna do lineup deslocada, formatos de horário diversos).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lerPlanilhaEvento, lerNumero, lerFaixaHorario, propostaExtras, PlanilhaInvalidaErro } from '../src/lib/lerPlanilhaEvento.ts'
import { mesclarFornecedores, mesclarLineup, propostaCampos } from '../src/lib/aplicarOsInfoEvento.ts'

const DIREITO: string[][] = [
  ['Direito Puc 2026'],
  ['Expominas I 19/12/2026 I Sábado I 23h às 08h'],
  ['Dados Gerais'],
  ['N° de formandos', '132', 'Atualizada dia 01/09'],
  ['N° de convidados', '2,452', '', 'contratar pastor, igreja reforma, cantor, som'],
  ['N° de mesas', '133'],
  ['FORMS de convidados', 'https://forms.gle/E5AHhmoPTPXp2PZP9'],
  ['Planta certa', 'PLANTA PUC DIREITO 26.pdf'],
  ['Impressões (Portaria)'],
  ['A&b'],
  ['A&B', 'Fornecedor', '', 'Observações', 'Horários:'],
  ['Buffet', 'Bravo', '', 'https://drive.google.com/file/d/1u4ZuoFkJ8oFkTkRa23JBdyHIm6nvYabO/view'],
  ['Hamburgueria', 'R$240,00 por pessoa'],
  ['Cerveja', 'Original'],
  ['Soft Drinks'],
  ['Bar', 'Up Drinks', 'Baile e pós baile'],
  ['Destilados', 'Gin Tanqueray ou Beefeater Vodka Ciroc ou Absolut Elyx Whisk 12 anos'],
  ['', 'Redbull'],
  ['Japa', 'Rokkon', 'Fechado com o Bravo', 'Cardápio: https://drive.google.com/file/d/1E7JJWrH89Ug'],
  ['Artístico'],
  ['HORÁRIO', 'ARTISTA', '', 'Observações'],
  ['23:00 a 23:15', 'Dj Alliance'],
  ['23:15 a 00:30', 'Putz Grilla', 'Banda Receptiva (Pop Rock)'],
  ['00:30 a 01:00', 'Cerimonia'],
  ['01:00 a 02:30', 'Henrique e Diego', 'Sertanejo'],
  ['02:30 a 03:00', 'Dj Alliance'],
  ['03:00 a 04:00', 'Lucas Beat', 'Eletrofunk'],
  ['04:00 a 04:30', 'Dj Alliance'],
  ['04:30 a 05:30', 'DubFlow', 'Funk'],
  ['05:30 a 06:00', 'Dj Alliance'],
  ['06:30 a 08:00', 'Banda do Marcão', 'Axe/Pagode Baiano'],
  [], [],
  ['Categoria', 'Observações'],
  ['Tema', 'Vermelho com Dourado'],
  ['Instagram', '@pucdireito26.2'],
  [], [], [], [],
  ['PARTE DA PRODUÇÃO NÃO MEXER'],
  ['', 'Fechado (S|N)', 'Contrato Assinado (S/N)', 'Tem logística (S/N)'],
  ['Dj Alliance'],
  ['Putz Grilla', 'Esta com a CF'],
  ['Henrique e Diego', 'S', 'S', 'N'],
]

// Loyola 9º: coluna do lineup DESLOCADA (horário em B, artista em C) e cabeçalho com horário em A
const LOYOLA9: string[][] = [
  ['9° ANO - COLÉGIO LOYOLA'],
  ['Mix Garden I 21/11/2026 I Sábado I 21h às 03h'],
  ['Dados Gerais'],
  ['N° de formandos', '191'],
  ['N° de convidados', '866'],
  ['N° de mesas', '71'],
  ['A&b'],
  ['A&B', 'Fornecedor', '', 'Observações', 'Horários:'],
  ['Buffet', 'BRAVO', '', '# CARDÁPIO – BRAVO ## BEBIDAS - Água com gás'],
  ['Hamburgueria', 'BRAVO'],
  ['Cerveja', 'Heinekein', '', 'Fechada'],
  ['Soft Drinks'],
  ['Bar', 'UP DRINKS', '', 'Drinks 9° LOYOLA Caips Gourmet'],
  ['Combinados(Benefícios)', '', '', 'Chuva de balões +01 carrinho de Bala Fini durante 04 horas de festa.'],
  ['Japa', 'Rokkon', '10/11 - Degustação', 'Comida japonesa Rokkon por 4 horas'],
  ['FOTOGRAFIA', 'Zoom vip', '', '3 fotógrafos das 21:00 as 03:00'],
  ['Artístico'],
  ['HORÁRIO', 'ARTISTA', '', 'Observações'],
  ['', '21:00 a 21:30', 'Dj Alliance'],
  ['', '21:30 a 23:00', 'Mary Popping'],
  ['', '23:00 a 23:30', 'Valsa'],
  ['', '23:30 a 01:00', 'Brandão'],
  ['', '01:00 a 02:30', 'Dubflow'],
  ['', '02:30 a 03:00', 'Dj alliance'],
  [],
  ['Cenografia e Decoração'],
  ['Categoria', 'Observações'],
  ['Tema', 'Futurista'],
  [],
  ['PARTE DA PRODUÇÃO NÃO MEXER'],
  ['', 'Fechado (S|N)', 'Contrato Assinado (S/N)', 'Tem logística (S/N)'],
  ['Brandão', 'S', 'S', 'N'],
  ['Dubflow', 'S', 'S', 'N'],
]

// Marista: dia "Terça", horários "as", sem cabeçalho de Cenografia
const MARISTA: string[][] = [
  ['Marista'],
  ['Mix Garden I 08/12/2026 I Terça I 23h às 05h'],
  ['Dados Gerais'],
  ['N° de formandos', '104', 'Atualizado dia 04/11'],
  ['N° de convidados', '684', 'Vendas fechadas'],
  ['N° de mesas', '48', '', '46 mesas formandos + 1 mesa prof + 1 mesa extra'],
  ['A&B', 'Fornecedor', '', 'Observações', 'Horários:'],
  ['Buffet', 'Maria Célia', 'Fechado', 'SALGADOS FRIOS Salmão com Cream Cheese'],
  ['Hamburgueria'],
  ['Soft Drinks', 'Refrigerantes, com e sem açúcar e Água mineral, com e sem gás'],
  ['Bar', 'Show Bar', 'Fechado', 'Penicilina Whisky, Limão Siciliano'],
  ['Destilados', 'Vodka Ketel One, Gin Tanqueray'],
  ['Artístico'],
  ['HORÁRIO', 'ARTISTA', '', 'Observações'],
  ['23:00 a 00:00', 'Dj Alliance'],
  ['00:00 a 00:30', 'Valsa'],
  ['00:30 a 01:30', 'Banda do Marcão', 'Fechado'],
  ['03:15 as 04:15', 'GBR', 'Fechado'],
  [],
  ['Categoria', 'Observações'],
  ['Tema', 'Aurora Boreal'],
]

// Bernoulli VSE: horários "21h as 22h00", "22h30 as 00h00"
const VSE: string[][] = [
  ['9° ANO - BERNOULLI VALE DO SERENO'],
  ['AVA I 04/12/2026 I Sexta- feira I 21h às 03h'],
  ['N° de formandos', '35'],
  ['N° de convidados', '189'],
  ['A&B', 'Fornecedor', '', 'Observações', 'Horários:'],
  ['Cerveja', 'Heineken', '', 'Garantida pelo Moretz - Bravo deu de cortesia para Alliance'],
  ['Artístico'],
  ['HORÁRIO', 'ARTISTA', '', 'Observações'],
  ['21h as 22h00', 'Dj Alliance'],
  ['22h30 as 00h00', 'Banda do Marcão'],
  ['00h30 a 01h30', 'Moretz', 'Cortesia Alliance'],
]

test('caminho feliz — aba Direito PUC 26: dados gerais, A&B e lineup lidos por rótulo', () => {
  const r = lerPlanilhaEvento(DIREITO)
  assert.equal(r.nomeEvento, 'Direito Puc 2026')
  assert.equal(r.local, 'Expominas')
  assert.equal(r.data, '19/12/2026')
  assert.equal(r.diaSemana, 'Sábado')
  assert.equal(r.horario, '23h às 08h')
  assert.equal(r.formandos, 132)
  assert.equal(r.convidados, 2452) // "2,452" é milhar, não decimal
  assert.equal(r.mesas, 133)
  assert.equal(r.tematica, 'Vermelho com Dourado')
  assert.deepEqual(r.fornecedores.map((f) => [f.servico, f.nome, f.status]), [
    ['Buffet', 'Bravo', 'aberto'], ['Cerveja', 'Original', 'aberto'], ['Bar', 'Up Drinks', 'aberto'], ['Japa', 'Rokkon', 'fechado'],
  ])
  // preço, lista de destilados e a linha-continuação NÃO viram fornecedor — ficam só no aviso
  assert.deepEqual(r.ignorados.map((i) => i.servico), ['Hamburgueria', 'Destilados', '(continuação da linha acima)'])
  assert.equal(r.lineup.length, 10)
  assert.deepEqual(r.lineup[0], { atracao: 'DJ Alliance', inicio: '23:00', fim: '23:15', status: 'aberto', obs: '' })
  assert.equal(r.lineup[1].obs, 'Banda Receptiva (Pop Rock)')
  assert.equal(r.lineup[9].atracao, 'Banda do Marcão')
  assert.equal(r.lineup[9].inicio, '06:30')
  // "S" no bloco da produção => fechada; "Esta com a CF" não conta
  assert.equal(r.lineup.find((l) => l.atracao === 'Henrique e Diego')?.status, 'fechado')
  assert.equal(r.lineup.find((l) => l.atracao === 'Putz Grilla')?.status, 'aberto')
})

test('layout deslocado — Loyola 9º: horário em B e artista em C; CAIXA ALTA vira Título; Fechada na observação', () => {
  const r = lerPlanilhaEvento(LOYOLA9)
  assert.equal(r.nomeEvento, '9° Ano - Colégio Loyola')
  assert.equal(r.local, 'Mix Garden')
  assert.equal(r.diaSemana, 'Sábado')
  assert.equal(r.tematica, 'Futurista')
  assert.equal(r.lineup.length, 6)
  assert.deepEqual(r.lineup.map((l) => l.atracao), ['DJ Alliance', 'Mary Popping', 'Valsa', 'Brandão', 'Dubflow', 'DJ Alliance'])
  assert.equal(r.lineup[5].inicio, '02:30')
  assert.equal(r.lineup.find((l) => l.atracao === 'Brandão')?.status, 'fechado')
  const forn = Object.fromEntries(r.fornecedores.map((f) => [f.servico, f]))
  assert.equal(forn['Buffet'].nome, 'Bravo')
  assert.equal(forn['Bar'].nome, 'Up Drinks')
  assert.equal(forn['Cerveja'].status, 'fechado') // "Fechada" na coluna de observações
  assert.equal(forn['Fotografia'].nome, 'Zoom vip')
  assert.ok(!('Combinados(Benefícios)' in forn), 'benefício sem fornecedor não vira linha')
})

test('Marista e VSE — dia "Terça", "Sexta- feira", horários "as" e "21h as 22h00"', () => {
  const m = lerPlanilhaEvento(MARISTA)
  assert.equal(m.diaSemana, 'Terça-feira')
  assert.equal(m.horario, '23h às 05h')
  assert.equal(m.mesas, 48)
  assert.equal(m.lineup.find((l) => l.atracao === 'GBR')?.inicio, '03:15')
  assert.equal(m.lineup.find((l) => l.atracao === 'GBR')?.status, 'fechado')
  assert.deepEqual(m.fornecedores.map((f) => f.nome), ['Maria Célia', 'Show Bar'])
  assert.equal(m.ignorados.length, 2) // soft drinks (descrição) e destilados
  assert.deepEqual(m.fornecedores.map((f) => f.status), ['fechado', 'fechado'])

  const v = lerPlanilhaEvento(VSE)
  assert.equal(v.diaSemana, 'Sexta-feira')
  assert.deepEqual(v.lineup.map((l) => [l.inicio, l.fim]), [['21:00', '22:00'], ['22:30', '00:00'], ['00:30', '01:30']])
  assert.equal(v.fornecedores[0].status, 'aberto') // "Garantida..." não é "fechado"
})

test('falha — aba sem nada de evento levanta erro claro; grade vazia também', () => {
  assert.throws(() => lerPlanilhaEvento([]), PlanilhaInvalidaErro)
  assert.throws(() => lerPlanilhaEvento([['Qualquer coisa'], ['Total', '10']]), PlanilhaInvalidaErro)
})

test('falha — lineup com horário sem atração gera aviso e é ignorado; dia da semana errado avisa', () => {
  const grade = [
    ['Teste'], ['Local X I 08/12/2026 I Domingo I 22h às 04h'],
    ['A&B', 'Fornecedor'],
    ['HORÁRIO', 'ARTISTA'],
    ['22:00 a 23:00', 'Dj Alliance'],
    ['23:00 a 23:30'],
    ['23:30 a 00:30', 'Banda Y'],
  ]
  const r = lerPlanilhaEvento(grade)
  assert.equal(r.lineup.length, 2)
  assert.ok(r.avisos.some((a) => /sem atração definida/.test(a)))
  assert.ok(r.avisos.some((a) => /Dia da semana/.test(a) && /Terça-feira/.test(a))) // 08/12/2026 é terça
})

test('falha — célula numérica/nula e linhas irregulares não quebram o parser', () => {
  const grade: unknown[][] = [
    ['Evento'], ['Local I 01/01/2027 I Sexta I 22h às 04h'], [null, undefined, 5],
    ['N° de formandos', 12], ['A&B', 'Fornecedor'], ['Bar', null], ['HORÁRIO', 'ARTISTA'], ['22:00 a 23:00', 'DJ X', 99],
  ]
  const r = lerPlanilhaEvento(grade)
  assert.equal(r.formandos, 12)
  assert.equal(r.lineup[0].atracao, 'DJ X')
  assert.equal(r.fornecedores.length, 0)
})

test('utilidades: lerNumero e lerFaixaHorario', () => {
  assert.equal(lerNumero('2,452'), 2452)
  assert.equal(lerNumero('2.452'), 2452)
  assert.equal(lerNumero('39 mesas'), 39)
  assert.equal(lerNumero('1001'), 1001)
  assert.equal(lerNumero('sem número'), null)
  assert.deepEqual(lerFaixaHorario('21h as 22h00'), { inicio: '21:00', fim: '22:00' })
  assert.deepEqual(lerFaixaHorario('00h30 a 01h30'), { inicio: '00:30', fim: '01:30' })
  assert.deepEqual(lerFaixaHorario('04:15 às 05:00'), { inicio: '04:15', fim: '05:00' })
  assert.equal(lerFaixaHorario('Observações'), null)
  assert.equal(lerFaixaHorario('25:00 a 26:00'), null)
})

test('integração com a mesclagem da OS: status vem da planilha; "mesclar" não sobrescreve o que já existe', () => {
  const r = lerPlanilhaEvento(DIREITO)
  const vazio = mesclarFornecedores([], r.fornecedores, 'substituir').lista
  assert.equal(vazio.find((f) => f.fornecedor === 'Rokkon')?.status, 'fechado')
  assert.equal(vazio.find((f) => f.fornecedor === 'Bravo')?.status, 'aberto')

  const existentes = [{ categoria: 'Buffet', fornecedor: 'BRAVO', status: 'aguardando' as const, contato: 'Ana' }]
  const m = mesclarFornecedores(existentes, r.fornecedores, 'mesclar')
  assert.equal(m.lista.find((f) => f.fornecedor === 'BRAVO')?.status, 'aguardando') // mantido
  assert.equal(m.lista.find((f) => f.fornecedor === 'BRAVO')?.contato, 'Ana')
  assert.equal(m.resumo.novos, 3)

  const l = mesclarLineup([], r.lineup, 'substituir')
  assert.equal(l.lista.length, 10)
  assert.equal(l.lista.find((x) => x.atracao === 'Henrique e Diego')?.status, 'fechado')
  // a madrugada vem depois da noite: 23:00 antes de 00:30 antes de 06:30
  assert.deepEqual(l.lista.map((x) => x.horarioInicio).slice(0, 3), ['23:00', '23:15', '00:30'])

  const info: any = { nomeEvento: '', diaSemana: '', local: '', horario: '', tematica: '', formandos: '' }
  const campos = propostaCampos(info, r as any).map((c) => c.campo)
  assert.deepEqual(campos.sort(), ['diaSemana', 'formandos', 'horario', 'local', 'nomeEvento', 'tematica'])
})

// ───────── layout B (abas de pré-evento / briefing): linhas "Data | Dia da semana | Local …", sem cabeçalho de lineup ─────────
const TROTE: string[][] = [
  ['FAMED 28'], ['Dados Gerais'],
  ['Data', '21/08'], ['Dia da semana', 'Sexta'], ['Pré Evento', 'Trote'], ['Temática', 'Caótica'], ['Local', 'Bar do Lipe'],
  ['Endereço', 'R. dos Jambos, 37 - Vila Cloris'], ['Horário', '18h às 22h'], ['Planilha com a turma'], ['Planilha interna'], ['Briefing inicial'],
  ['Dados Gerais'],
  ['Total de convidados', '150'], ['N° de formandos', '20'], ['N° de formandos pagantes', '20'],
  ['Data limite para participar como formando', 'Não há'], ['Data para adimplencia', 'Não há'], ['Bolsa Folia individual'],
  ['Venda de Convite', 'Gratuito'], ['Link de venda', 'Gratuito'],
  ['Fornecedores'], ['Buffet', 'Food Truck'], ['Bar', 'Verace'], ['Chopp'],
  ['Artístico'],
  ['18h30 às 20h', 'DJ Gab'], ['20h às 21h30', 'Gui Dias'], ['21h30 às 23h', 'FABR'], ['23h às 00h', 'Som no Spotify'],
  ['Extras'],
]

const MEIO_PUC28: string[][] = [
  ['PUC 28'], ['Dados Gerais', '', '', '', '', 'inicio das vendas: 08/06 - fim das vendas: 11/08'],
  ['Data', '04/09'], ['Dia da semana', 'Sexta', '', '', 'Acompanhante + Sorteio', '88'], ['Pré Evento', 'Meio Advogado'], ['Temática', 'Mini Baile'],
  ['Local', 'Das Haus'], ['Endereço', 'R. José Rodrigues Pereira, 739 - Buritis'], ['Horário', '23h ás 05h'],
  ['Planilha com a turma', 'https://docs.google.com/spreadsheets/d/1eaaRcMX5I68P3Zz7FDGM6zqZ0Eu4rQ'], ['Planilha interna'], ['Briefing inicial'],
  ['Dados Gerais'],
  ['Total de convidados', '321'], ['N° de formandos', '92'], ['N° de formandos pagantes', '91.5'],
  ['Data limite para participar como formando', '11/08'], ['Data para adimplencia', '18/08'], ['Bolsa Folia individual', 'R$ 875,00'],
  ['Venda de Convite', 'Sympla + Pix sem taxa para comissão'], ['Link de venda', 'https://www.sympla.com.br/evento/meio-advogado-puc-28/3453406'],
  ['Fornecedores'], ['Buffet', 'MARIA CÉLIA', 'Contrato ok'], ['Bar', 'UP DRINKS', 'Contrato a assinar'],
  ['Artístico'],
]

const CMMG74: string[][] = [
  ['CMMG 74'], ['Dados Gerais'],
  ['Data', '11/07'], ['Dia da semana', 'Sábado'], ['Pré Evento', 'Baile'], ['Temática'], ['Local', 'Expominas pav. 1 e 2'], ['Endereço'], ['Horário', '22h às 10h'],
  ['Total de convidados', '4380'], ['N° de formandos', '182'], ['N° de formandos pagantes', '182'],
  ['Fornecedores'],
  ['Buffet', 'Bavo'],
  ['Bebidas Volante Alliance', 'Whisky Chivas -> Showbar vai disponibilizar para o Bravo Redbull -> trazido pela Alliance'],
  ['Bar', 'Showbar', 'Bar de Drinks: Ketel One, Tanqueray e Jameson'],
  ['Artístico'],
  ['22:00 - 23:30', 'Dj Alliance'], ['23:30 - 00:00', 'Valsa'], ['00:00 - 01:30', 'Henrique & Diego', 'CF Produtora'],
  ['08:30 - 10:00', 'Nellin', 'Rafa Xavier'],
  ['Extras'], ['Bar de auto atendimento', 'Shots de Ballena'],
]

const UNIFENAS44: string[][] = [
  ['UNIFENAS 44'], ['Dados Gerais'],
  ['Data', '07/08'], ['Dia da semana', 'Sexta'], ['Pré Evento', 'Fim do Ciclo básico'], ['Temática', 'Entre ciclos'],
  ['Local', 'Não definido'], ['Endereço', 'Não definido'], ['Horário', '22h ás 04h'],
  ['Total de convidados', '61'], ['N° de formandos', '61'], ['N° de formandos pagantes', '57.5'],
  ['Data para adimplencia', 'Até Julho'], ['Bolsa Folia individual', 'R$ 562.50'], ['Venda de Convite'], ['Link de venda'],
  ['Fornecedores'], ['Buffet', 'Buffet Magnolia'], ['Bar', 'Up Drinks'], ['Chopp'],
  ['Artístico'],
  ['22:00 a 23:00', 'Renato ribeiro'], ['23:00 a 00:00'], ['00:00 as 01:00'], ['01:30 as 02:00'],
  ['Extras'],
]

test('layout B — Trote FAMED 28: data completa com o ano do projeto, tipo, tema, lineup sem cabeçalho', () => {
  const r = lerPlanilhaEvento(TROTE, { ano: 2026 })
  assert.equal(r.nomeEvento, 'FAMED 28')
  assert.equal(r.data, '21/08/2026')
  assert.equal(r.diaSemana, 'Sexta-feira') // 21/08/2026 é sexta: sem aviso de dia errado
  assert.ok(!r.avisos.some((a) => /Dia da semana/.test(a)))
  assert.equal(r.local, 'Bar do Lipe')
  assert.equal(r.horario, '18h às 22h')
  assert.equal(r.tematica, 'Caótica')
  assert.equal(r.formandos, 20)
  assert.equal(r.convidados, 150)
  assert.deepEqual(r.extras, { tipo: 'Trote', pagantes: '20', dataAdimplencia: 'Não há', vendaDeConvite: 'Gratuito' }) // "Não há" é informação; "Gratuito" não é link; sem Bolsa Folia
  assert.deepEqual(r.fornecedores.map((f) => [f.servico, f.nome]), [['Buffet', 'Food Truck'], ['Bar', 'Verace']])
  assert.deepEqual(r.lineup.map((l) => [l.inicio, l.fim, l.atracao]), [
    ['18:30', '20:00', 'DJ Gab'], ['20:00', '21:30', 'Gui Dias'], ['21:30', '23:00', 'FABR'], ['23:00', '00:00', 'Som no Spotify'],
  ])
})

test('layout B — Meio PUC 28: contrato ok/a assinar, link de venda, bolsa folia, "23h ás 05h"', () => {
  const r = lerPlanilhaEvento(MEIO_PUC28, { ano: 2026 })
  assert.equal(r.data, '04/09/2026')
  assert.equal(r.horario, '23h às 05h')
  assert.equal(r.local, 'Das Haus')
  assert.equal(r.extras.bolsaFolia, 'R$ 875,00')
  assert.equal(r.extras.dataAdimplencia, '18/08')
  assert.equal(r.extras.pagantes, '91.5')
  assert.match(r.extras.linkVenda ?? '', /^https:\/\/www\.sympla\.com\.br\//)
  assert.deepEqual(r.fornecedores.map((f) => [f.nome, f.status]), [['Maria Célia', 'fechado'], ['Up Drinks', 'aguardando']])
  assert.deepEqual(r.lineup, []) // "Artístico" sem horários ainda
  assert.ok(r.avisos.some((a) => /lineup está vazio/.test(a)))
})

test('layout B — CMMG 74: tema vazio fica vazio, horário que vira o dia, "22:00 - 23:30", descrição não vira fornecedor', () => {
  const r = lerPlanilhaEvento(CMMG74, { ano: 2026 })
  assert.equal(r.tematica, '')
  assert.equal(r.horario, '22h às 10h')
  assert.equal(r.convidados, 4380)
  assert.deepEqual(r.fornecedores.map((f) => f.nome), ['Bavo', 'Showbar'])
  assert.equal(r.ignorados.length, 1)
  assert.equal(r.ignorados[0].servico, 'Bebidas Volante Alliance')
  assert.deepEqual(r.lineup.map((l) => l.inicio), ['22:00', '23:30', '00:00', '08:30'])
  assert.equal(r.lineup[2].atracao, 'Henrique & Diego')
  assert.equal(r.lineup[2].obs, 'CF Produtora')
})

test('layout B — UNIFENAS 44: placeholders ("Não definido") não viram valor; horários sem atração viram 1 aviso', () => {
  const r = lerPlanilhaEvento(UNIFENAS44, { ano: 2026 })
  assert.equal(r.local, '')
  assert.equal(r.tematica, 'Entre ciclos') // texto já misto: não mexe
  assert.equal(r.horario, '22h às 04h') // "ás" (sem crase) normalizado
  assert.equal(r.lineup.length, 1)
  assert.equal(r.lineup[0].atracao, 'Renato ribeiro')
  assert.equal(r.avisos.filter((a) => /sem atração definida/.test(a)).length, 1)
  assert.ok(r.avisos.some((a) => /3 horário/.test(a)))
  assert.equal(r.extras.dataAdimplencia, 'Até Julho')
  assert.equal(r.extras.vendaDeConvite, undefined)
})

test('layout B — sem ano no projeto: data "21/08" NÃO é importada e avisa', () => {
  const r = lerPlanilhaEvento(TROTE)
  assert.equal(r.data, '')
  assert.ok(r.avisos.some((a) => /não tem ano/.test(a)))
  // dia da semana ainda vem; nada quebra
  assert.equal(r.diaSemana, 'Sexta-feira')
})

test('propostaExtras — só o que difere; marcado de início só se o campo está vazio; link vazio no sistema = null', () => {
  const r = lerPlanilhaEvento(MEIO_PUC28, { ano: 2026 })
  const campos = propostaExtras({ tipo: 'Meio Advogado', pagantes: '', bolsaFolia: 'R$ 800,00', dataAdimplencia: '', vendaDeConvite: '', linkVenda: null }, r)
  assert.deepEqual(campos.map((c) => c.campo), ['pagantes', 'bolsaFolia', 'dataAdimplencia', 'vendaDeConvite', 'linkVenda'])
  assert.equal(campos.find((c) => c.campo === 'bolsaFolia')?.aplicarPadrao, false) // já tem valor: não sobrescreve sem escolha
  assert.equal(campos.find((c) => c.campo === 'pagantes')?.aplicarPadrao, true)
})
