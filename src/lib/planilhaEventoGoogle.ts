// Acesso (somente leitura) à planilha "EVENTOS 2026 - INFORMAÇÕES" pela API do Google Sheets.
// O vínculo projeto ↔ aba guarda o `gid` (id numérico da aba), que NÃO muda quando alguém renomeia a aba;
// o título atual é resolvido a cada leitura.

/** Planilha "EVENTOS 2026 - INFORMAÇÕES" — só pré-preenche o campo; pode ser trocada por outro link. */
export const PLANILHA_EVENTOS_ID_PADRAO = '1VpA4_lRcZlJ75Qc93VZZZvwW748Xnw-UsmQVCB-tRjc'

export interface AbaPlanilha { gid: number; titulo: string }

export class TokenGoogleExpiradoErro extends Error {
  readonly tipo = 'TOKEN_EXPIRADO'
  constructor() { super('Sessão do Google expirada. Conecte de novo e tente outra vez.') }
}

/** Aceita o link completo (…/d/<id>/edit#gid=…) ou o próprio id. */
export function extrairIdPlanilha(entrada: string): string | null {
  const t = entrada.trim()
  const m = t.match(/\/d\/([A-Za-z0-9_-]{20,})/)
  if (m) return m[1]
  return /^[A-Za-z0-9_-]{20,}$/.test(t) ? t : null
}

/** gid que vem no link (…#gid=123), se houver — usado para pré-selecionar a aba. */
export function extrairGidDoLink(entrada: string): number | null {
  const m = entrada.match(/[#?&]gid=(\d+)/)
  return m ? Number(m[1]) : null
}

export function linkDaAba(spreadsheetId: string, gid: number): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit#gid=${gid}`
}

async function chamar(url: string, token: string): Promise<any> {
  const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (resp.status === 401) throw new TokenGoogleExpiradoErro()
  if (resp.status === 403) throw new Error('Sem permissão para esta planilha. Confira se ela está compartilhada com a conta Google conectada.')
  if (resp.status === 404) throw new Error('Planilha não encontrada. Confira o link.')
  if (!resp.ok) {
    const corpo = await resp.json().catch(() => ({})) as { error?: { message?: string } }
    throw new Error(corpo.error?.message ?? `Erro ao acessar a planilha (HTTP ${resp.status})`)
  }
  return resp.json()
}

export async function listarAbasPlanilha(spreadsheetId: string, token: string): Promise<{ titulo: string; abas: AbaPlanilha[] }> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties(sheetId,title,hidden)`
  const j = await chamar(url, token) as { properties?: { title?: string }; sheets?: { properties: { sheetId: number; title: string; hidden?: boolean } }[] }
  return {
    titulo: j.properties?.title ?? '',
    abas: (j.sheets ?? []).filter((s) => !s.properties.hidden).map((s) => ({ gid: s.properties.sheetId, titulo: s.properties.title })),
  }
}

/** Lê a aba pelo gid (resolve o título atual primeiro). Valores como aparecem na tela (FORMATTED_VALUE). */
export async function lerAbaPorGid(spreadsheetId: string, gid: number, token: string): Promise<{ titulo: string; valores: unknown[][] }> {
  const { abas } = await listarAbasPlanilha(spreadsheetId, token)
  const aba = abas.find((a) => a.gid === gid)
  if (!aba) throw new Error('A aba vinculada não existe mais nesta planilha (foi apagada ou ocultada). Vincule outra aba.')
  const range = `'${aba.titulo.replace(/'/g, "''")}'`
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`
  const j = await chamar(url, token) as { values?: unknown[][] }
  return { titulo: aba.titulo, valores: j.values ?? [] }
}

/**
 * Ordena as abas pondo primeiro as que citam o dia/mês do evento (ex.: "Baile Direito 26 | 19/12" para 2026-12-19).
 * Só sugestão — quem decide é a pessoa.
 */
export function ordenarAbasPorData(abas: AbaPlanilha[], dataIso: string | null | undefined): { aba: AbaPlanilha; sugerida: boolean }[] {
  const m = dataIso?.match(/^(\d{4})-(\d{2})-(\d{2})/)
  const marcas = m ? [`${m[3]}/${m[2]}`, `${m[3]}${m[2]}`, `${Number(m[3])}/${Number(m[2])}`] : []
  const sugere = (t: string) => marcas.some((x) => new RegExp(`(^|\\D)${x.replace('/', '\\/')}(\\D|$)`).test(t))
  const itens = abas.map((aba) => ({ aba, sugerida: sugere(aba.titulo) }))
  return [...itens.filter((i) => i.sugerida), ...itens.filter((i) => !i.sugerida)]
}
