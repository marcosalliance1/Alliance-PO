// Rodar: node --import ./tests/ts-resolver.mjs --test tests/*.test.ts
// Acesso à planilha de eventos: id/link, ordenação de abas por data e erros da API (fetch simulado).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extrairIdPlanilha, extrairGidDoLink, ordenarAbasPorData, listarAbasPlanilha, lerAbaPorGid, TokenGoogleExpiradoErro, linkDaAba } from '../src/lib/planilhaEventoGoogle.ts'

const ID = '1VpA4_lRcZlJ75Qc93VZZZvwW748Xnw-UsmQVCB-tRjc'
const resposta = (status: number, corpo: unknown) => ({ status, ok: status >= 200 && status < 300, json: async () => corpo }) as any
const comFetch = async (fn: (url: string) => any, teste: () => Promise<void>) => {
  const antes = globalThis.fetch
  globalThis.fetch = (async (u: any) => fn(String(u))) as any
  try { await teste() } finally { globalThis.fetch = antes }
}

test('link e id: aceita URL completa, id puro e gid; rejeita lixo', () => {
  assert.equal(extrairIdPlanilha(`https://docs.google.com/spreadsheets/d/${ID}/edit?gid=123#gid=123`), ID)
  assert.equal(extrairIdPlanilha(ID), ID)
  assert.equal(extrairIdPlanilha('  ' + ID + '  '), ID)
  assert.equal(extrairIdPlanilha('abc'), null)
  assert.equal(extrairIdPlanilha(''), null)
  assert.equal(extrairGidDoLink(`https://docs.google.com/spreadsheets/d/${ID}/edit?gid=987654#gid=987654`), 987654)
  assert.equal(extrairGidDoLink(`https://docs.google.com/spreadsheets/d/${ID}/edit`), null)
  assert.equal(linkDaAba(ID, 5), `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=5`)
})

test('abas: as que citam a data do evento vêm primeiro; sem data, ordem original', () => {
  const abas = [
    { gid: 1, titulo: 'Baile LOYOLA(16/12)' }, { gid: 2, titulo: 'Baile Direito 26 | 19/12' }, { gid: 3, titulo: 'Baile MARISTA - 08/12' },
    { gid: 4, titulo: 'Baile 9° ANO - LOYOLA - 21/11' },
  ]
  const r = ordenarAbasPorData(abas, '2026-12-19')
  assert.deepEqual(r.map((x) => x.aba.gid), [2, 1, 3, 4])
  assert.deepEqual(r.map((x) => x.sugerida), [true, false, false, false])
  assert.equal(ordenarAbasPorData(abas, '2026-12-08')[0].aba.gid, 3)
  assert.equal(ordenarAbasPorData(abas, '2026-11-21')[0].aba.gid, 4)
  assert.deepEqual(ordenarAbasPorData(abas, null).map((x) => x.aba.gid), [1, 2, 3, 4])
  // 19/12 não pode casar com "119/12" nem "19/121"
  assert.equal(ordenarAbasPorData([{ gid: 9, titulo: 'x 119/12' }], '2026-12-19')[0].sugerida, false)
})

test('listar abas: usa gid, esconde abas ocultas', async () => {
  await comFetch(() => resposta(200, { properties: { title: 'EVENTOS' }, sheets: [{ properties: { sheetId: 10, title: 'A' } }, { properties: { sheetId: 11, title: 'B', hidden: true } }] }), async () => {
    const r = await listarAbasPlanilha(ID, 'tok')
    assert.deepEqual(r.abas, [{ gid: 10, titulo: 'A' }])
    assert.equal(r.titulo, 'EVENTOS')
  })
})

test('ler por gid: resolve o título atual, cita o nome com aspas e devolve os valores', async () => {
  const urls: string[] = []
  await comFetch((u) => {
    urls.push(u)
    return u.includes('/values/') ? resposta(200, { values: [['x', 'y']] }) : resposta(200, { sheets: [{ properties: { sheetId: 77, title: "Baile D'Ouro | 19/12" } }] })
  }, async () => {
    const r = await lerAbaPorGid(ID, 77, 'tok')
    assert.equal(r.titulo, "Baile D'Ouro | 19/12")
    assert.deepEqual(r.valores, [['x', 'y']])
    assert.ok(urls[1].includes(encodeURIComponent("'Baile D''Ouro | 19/12'")), urls[1])
  })
})

test('falha — 401 pede reconexão, 403 sem permissão, 404 link inválido, aba apagada, aba vazia', async () => {
  await comFetch(() => resposta(401, {}), async () => { await assert.rejects(() => listarAbasPlanilha(ID, 't'), TokenGoogleExpiradoErro) })
  await comFetch(() => resposta(403, {}), async () => { await assert.rejects(() => listarAbasPlanilha(ID, 't'), /Sem permissão/) })
  await comFetch(() => resposta(404, {}), async () => { await assert.rejects(() => listarAbasPlanilha(ID, 't'), /não encontrada/) })
  await comFetch(() => resposta(500, { error: { message: 'boom' } }), async () => { await assert.rejects(() => listarAbasPlanilha(ID, 't'), /boom/) })
  await comFetch(() => resposta(200, { sheets: [{ properties: { sheetId: 1, title: 'A' } }] }), async () => { await assert.rejects(() => lerAbaPorGid(ID, 999, 't'), /não existe mais/) })
  await comFetch((u) => (u.includes('/values/') ? resposta(200, {}) : resposta(200, { sheets: [{ properties: { sheetId: 1, title: 'A' } }] })), async () => {
    assert.deepEqual((await lerAbaPorGid(ID, 1, 't')).valores, [])
  })
})
