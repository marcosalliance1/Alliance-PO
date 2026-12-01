import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Sheet, X, AlertTriangle, Loader2, ExternalLink } from 'lucide-react'
import type { Projeto, InfoEvento, VinculoPlanilhaEvento, FornecedorStatus } from '../../types'
import { useGoogleAuth } from '../../contexts/GoogleAuthContext'
import {
  PLANILHA_EVENTOS_ID_PADRAO, extrairIdPlanilha, extrairGidDoLink, linkDaAba, listarAbasPlanilha, lerAbaPorGid,
  ordenarAbasPorData, TokenGoogleExpiradoErro, type AbaPlanilha,
} from '../../lib/planilhaEventoGoogle'
import { lerPlanilhaEvento, propostaExtras, PlanilhaInvalidaErro, type PlanilhaLida } from '../../lib/lerPlanilhaEvento'
import { propostaCampos, mesclarFornecedores, mesclarLineup, divergencias } from '../../lib/aplicarOsInfoEvento'

interface Props {
  projeto: Projeto
  info: InfoEvento
  /** 'vincular' escolhe a aba; 'ler' lê a aba já vinculada e mostra a prévia */
  modo: 'vincular' | 'ler'
  /** grava e fecha */
  onAplicar: (info: InfoEvento) => void
  /** grava sem fechar (usado em "Vincular e ler") */
  onSalvar: (info: InfoEvento) => void
  onFechar: () => void
}

type Mescla = 'mesclar' | 'substituir'

/** campos escalares propostos: os da OS (nome, local, horário…) + os que só a planilha tem (pagantes, bolsa folia…) */
function todosCampos(info: InfoEvento, lida: PlanilhaLida) {
  return [...propostaCampos(info, lida), ...propostaExtras(info, lida)]
}

const STATUS_ROTULO: Record<FornecedorStatus, string> = { aberto: 'em aberto', aguardando: 'aguardando assinatura', fechado: 'fechado' }
const STATUS_COR: Record<FornecedorStatus, string> = {
  aberto: 'text-muted', aguardando: 'text-warning', fechado: 'text-success',
}

export const ModalPlanilhaEvento: React.FC<Props> = ({ projeto, info, modo, onAplicar, onSalvar, onFechar }) => {
  const { accessToken, conectado, logando, conectar, invalidarToken } = useGoogleAuth()
  const [etapa, setEtapa] = useState<'vincular' | 'ler'>(modo)
  const [vinculo, setVinculo] = useState<VinculoPlanilhaEvento | undefined>(info.planilhaEvento)
  const [erro, setErro] = useState('')

  // ── vincular ──
  const [link, setLink] = useState(info.planilhaEvento ? linkDaAba(info.planilhaEvento.spreadsheetId, info.planilhaEvento.gid) : `https://docs.google.com/spreadsheets/d/${PLANILHA_EVENTOS_ID_PADRAO}/edit`)
  const [carregando, setCarregando] = useState(false)
  const [abas, setAbas] = useState<{ aba: AbaPlanilha; sugerida: boolean }[] | null>(null)
  const [tituloPlanilha, setTituloPlanilha] = useState('')
  const [idCarregado, setIdCarregado] = useState('')
  const [gidEscolhido, setGidEscolhido] = useState<number | null>(info.planilhaEvento?.gid ?? null)
  const [busca, setBusca] = useState('')

  // ── ler ──
  const [lendo, setLendo] = useState(false)
  const [lida, setLida] = useState<PlanilhaLida | null>(null)
  const [tituloLido, setTituloLido] = useState('')
  const [marcados, setMarcados] = useState<Record<string, boolean>>({})
  const [modoForn, setModoForn] = useState<Mescla>('mesclar')
  const [modoLine, setModoLine] = useState<Mescla>('mesclar')
  const [usarForn, setUsarForn] = useState(true)
  const [usarLine, setUsarLine] = useState(true)
  const tentouLer = useRef(false)

  function tratarErro(e: unknown, padrao: string) {
    if (e instanceof TokenGoogleExpiradoErro) { invalidarToken(); setErro(e.message); return }
    setErro(e instanceof Error && e.message ? e.message : padrao)
  }

  async function carregarAbas() {
    setErro('')
    const id = extrairIdPlanilha(link)
    if (!id) { setErro('Link inválido. Cole o link da planilha do Google (ou o id dela).'); return }
    if (!accessToken) { setErro('Conecte o Google primeiro.'); return }
    setCarregando(true)
    try {
      const r = await listarAbasPlanilha(id, accessToken)
      const ordenadas = ordenarAbasPorData(r.abas, projeto.tap.dataEvento)
      setAbas(ordenadas); setTituloPlanilha(r.titulo); setIdCarregado(id)
      const gidLink = extrairGidDoLink(link)
      const preferida = [gidLink, vinculo?.spreadsheetId === id ? vinculo.gid : null].find((g) => g != null && r.abas.some((a) => a.gid === g))
      setGidEscolhido(preferida ?? ordenadas.find((o) => o.sugerida)?.aba.gid ?? null)
    } catch (e) { tratarErro(e, 'Não consegui abrir a planilha.') } finally { setCarregando(false) }
  }

  function novoVinculo(): VinculoPlanilhaEvento | null {
    const aba = abas?.find((a) => a.aba.gid === gidEscolhido)?.aba
    if (!aba || !idCarregado) return null
    return { spreadsheetId: idCarregado, gid: aba.gid, titulo: aba.titulo, vinculadoEm: new Date().toISOString() }
  }

  function vincular(depoisLer: boolean) {
    const v = novoVinculo()
    if (!v) return
    const novoInfo = { ...info, planilhaEvento: v }
    if (depoisLer) { onSalvar(novoInfo); setVinculo(v); setLida(null); tentouLer.current = false; setEtapa('ler') } else onAplicar(novoInfo)
  }

  async function ler() {
    if (!vinculo || !accessToken) return
    setErro(''); setLendo(true); setLida(null)
    try {
      const r = await lerAbaPorGid(vinculo.spreadsheetId, vinculo.gid, accessToken)
      const ano = Number(projeto.tap.dataEvento?.slice(0, 4)) || undefined
      const dados = lerPlanilhaEvento(r.valores, { ano })
      setTituloLido(r.titulo); setLida(dados)
      const m: Record<string, boolean> = {}
      for (const c of todosCampos(info, dados)) m[c.campo] = c.aplicarPadrao
      setMarcados(m)
    } catch (e) {
      if (e instanceof PlanilhaInvalidaErro) setErro(e.message); else tratarErro(e, 'Não consegui ler a aba.')
    } finally { setLendo(false) }
  }

  // sessão do Google caiu: ao reconectar, lê de novo sozinho
  useEffect(() => { if (!accessToken) tentouLer.current = false }, [accessToken])

  // lê sozinho ao abrir em "ler" (uma vez por vínculo), assim que houver sessão Google
  useEffect(() => {
    if (etapa === 'ler' && vinculo && accessToken && !tentouLer.current) { tentouLer.current = true; void ler() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapa, vinculo, accessToken])

  const campos = useMemo(() => (lida ? todosCampos(info, lida) : []), [lida, info])
  const forn = useMemo(() => (lida ? mesclarFornecedores(info.fornecedores, lida.fornecedores, modoForn) : null), [lida, info, modoForn])
  const line = useMemo(() => (lida ? mesclarLineup(info.lineup, lida.lineup, modoLine) : null), [lida, info, modoLine])
  const diverge = useMemo(() => (lida ? divergencias(lida, { convidadosSistema: projeto.totalConvidadosAtual, dataEventoIso: projeto.tap.dataEvento }, 'a planilha') : []), [lida, projeto])

  function aplicar() {
    if (!lida || !vinculo) return
    const patch: Record<string, string> = {}
    for (const c of campos) if (marcados[c.campo]) patch[c.campo] = c.novo
    const listas: Partial<InfoEvento> = {}
    if (usarForn && forn) listas.fornecedores = forn.lista
    if (usarLine && line) listas.lineup = line.lista
    onAplicar({ ...info, ...(patch as Partial<InfoEvento>), ...listas, planilhaEvento: { ...vinculo, lidoEm: new Date().toISOString() } })
  }

  const btn = 'px-3 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50'
  const selCls = 'w-full max-w-full bg-surface border border-bordercol rounded px-2 py-1 text-xs text-white outline-none'
  const abasVisiveis = (abas ?? []).filter((a) => !busca.trim() || a.aba.titulo.toLowerCase().includes(busca.trim().toLowerCase()))

  const conectarBloco = (
    <button onClick={conectar} disabled={logando} className={`${btn} w-full border border-dashed border-bordercol text-muted hover:text-accent hover:border-accent/50 py-5 flex items-center justify-center gap-2`}>
      {logando ? <><Loader2 className="w-4 h-4 animate-spin" /> Conectando…</> : <><Sheet className="w-4 h-4" /> Conectar com o Google para acessar a planilha</>}
    </button>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onClick={onFechar}>
      <div className="bg-surface-2 border border-bordercol rounded-card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="text-white font-semibold text-sm flex items-center gap-2">
              <Sheet className="w-4 h-4 text-accent" /> {etapa === 'vincular' ? 'Vincular planilha do evento' : 'Ler da planilha'}
            </h3>
            <p className="text-xs text-muted mt-1">
              {etapa === 'vincular'
                ? 'Escolha a aba da planilha que corresponde a este evento. Só lê a planilha — nada é alterado nela.'
                : 'Lê a aba vinculada. Nada é gravado no sistema até você confirmar.'}
            </p>
          </div>
          <button onClick={onFechar} className="text-muted hover:text-white shrink-0" title="Fechar"><X className="w-4 h-4" /></button>
        </div>

        {!conectado && conectarBloco}

        {erro && <p className="mt-3 text-xs text-danger flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />{erro}</p>}

        {/* ───── VINCULAR ───── */}
        {etapa === 'vincular' && conectado && (
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] text-muted mb-1">Link da planilha</label>
              <div className="flex gap-2">
                <input value={link} onChange={(e) => setLink(e.target.value)} className="flex-1 min-w-0 bg-surface border border-bordercol rounded-lg px-3 py-2 text-white text-xs outline-none focus:border-accent" />
                <button onClick={carregarAbas} disabled={carregando} className={`${btn} border border-accent/40 text-accent hover:bg-accent/10 shrink-0`}>
                  {carregando ? <Loader2 className="w-4 h-4 animate-spin" /> : abas ? 'Recarregar' : 'Carregar abas'}
                </button>
              </div>
            </div>

            {abas && (
              <div>
                <label className="block text-[11px] text-muted mb-1">
                  Aba de <b className="text-white">{tituloPlanilha || 'planilha'}</b> ({abas.length}) — as que citam a data do evento aparecem primeiro
                </label>
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Filtrar abas…" className="w-full mb-1.5 bg-surface border border-bordercol rounded-lg px-3 py-1.5 text-white text-xs outline-none focus:border-accent" />
                <div className="max-h-56 overflow-y-auto border border-bordercol rounded-lg divide-y divide-bordercol/40">
                  {abasVisiveis.length === 0 && <p className="text-xs text-muted p-3">Nenhuma aba com esse texto.</p>}
                  {abasVisiveis.map(({ aba, sugerida }) => (
                    <label key={aba.gid} className={`flex items-center gap-2 px-3 py-2 text-xs cursor-pointer hover:bg-white/5 ${gidEscolhido === aba.gid ? 'bg-accent/10' : ''}`}>
                      <input type="radio" name="aba-planilha" checked={gidEscolhido === aba.gid} onChange={() => setGidEscolhido(aba.gid)} />
                      <span className="text-white break-words min-w-0">{aba.titulo}</span>
                      {sugerida && <span className="text-[10px] text-success border border-success/30 rounded px-1.5 shrink-0">data confere</span>}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
              <div>
                {vinculo && (
                  <button onClick={() => { const { planilhaEvento: _, ...resto } = info; onAplicar(resto as InfoEvento) }} className="text-xs text-muted hover:text-danger underline">
                    Remover vínculo atual
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <button onClick={onFechar} className={`${btn} text-muted hover:text-white`}>Cancelar</button>
                <button onClick={() => vincular(false)} disabled={gidEscolhido == null} className={`${btn} border border-accent/40 text-accent hover:bg-accent/10`}>Só vincular</button>
                <button onClick={() => vincular(true)} disabled={gidEscolhido == null} className={`${btn} bg-accent text-white hover:opacity-90`}>Vincular e ler</button>
              </div>
            </div>
          </div>
        )}

        {/* ───── LER ───── */}
        {etapa === 'ler' && conectado && (
          <div className="space-y-4">
            {vinculo && (
              <p className="text-xs text-muted">
                Aba <b className="text-white">{tituloLido || vinculo.titulo}</b>{' '}
                <a href={linkDaAba(vinculo.spreadsheetId, vinculo.gid)} target="_blank" rel="noreferrer" className="text-accent hover:underline inline-flex items-center gap-0.5">abrir <ExternalLink className="w-3 h-3" /></a>
                {' · '}<button onClick={() => { setEtapa('vincular'); setAbas(null); setErro('') }} className="text-accent hover:underline">trocar aba</button>
                {lida && <> · <button onClick={() => void ler()} disabled={lendo} className="text-accent hover:underline">ler de novo</button></>}
              </p>
            )}

            {lendo && <p className="text-xs text-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Lendo a aba…</p>}

            {lida && (
              <>
                {(lida.avisos.length > 0 || diverge.length > 0) && (
                  <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 space-y-1">
                    {[...lida.avisos, ...diverge].map((a, i) => (
                      <p key={i} className="text-xs text-warning flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />{a}</p>
                    ))}
                  </div>
                )}

                <div>
                  <h4 className="text-white text-xs font-semibold mb-2">Dados do evento</h4>
                  {campos.length === 0 ? <p className="text-xs text-muted">Os campos da aba já estão iguais à planilha.</p> : (
                    <div className="space-y-1.5">
                      {campos.map((c) => (
                        <label key={c.campo} className="flex items-start gap-2 text-xs cursor-pointer">
                          <input type="checkbox" className="mt-0.5" checked={!!marcados[c.campo]} onChange={(e) => setMarcados({ ...marcados, [c.campo]: e.target.checked })} />
                          <span className="text-muted w-28 shrink-0">{c.rotulo}</span>
                          <span className="text-white">{c.novo}</span>
                          {c.atual && <span className="text-warning">(hoje: {c.atual} — será trocado se marcar)</span>}
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="flex items-center gap-2 text-xs text-white font-semibold cursor-pointer">
                    <input type="checkbox" checked={usarForn} onChange={(e) => setUsarForn(e.target.checked)} /> Fornecedores ({lida.fornecedores.length} na planilha)
                  </label>
                  {usarForn && forn && (
                    <div className="mt-1.5 ml-5 space-y-1.5">
                      <select className={selCls} value={modoForn} onChange={(e) => setModoForn(e.target.value as Mescla)}>
                        <option value="mesclar">Mesclar: manter os que já existem e acrescentar os que faltam</option>
                        <option value="substituir">Substituir a lista inteira pela da planilha</option>
                      </select>
                      <p className="text-[11px] text-muted">
                        {modoForn === 'mesclar' ? `${forn.resumo.novos} novo(s); ${info.fornecedores.length} já existente(s) ficam como estão (situação, contato e telefone não são trocados).` : `A lista atual (${info.fornecedores.length}) será trocada.`}
                      </p>
                      <ul className="text-[11px] space-y-0.5">
                        {lida.fornecedores.map((f, i) => (
                          <li key={i} className="text-muted"><span className="text-white">{f.servico}</span> — {f.nome} <span className={STATUS_COR[f.status]}>· {STATUS_ROTULO[f.status]}</span></li>
                        ))}
                      </ul>
                      {lida.ignorados.length > 0 && (
                        <details className="text-[11px] text-muted">
                          <summary className="cursor-pointer text-warning">{lida.ignorados.length} linha(s) da tabela A&B não importadas</summary>
                          <ul className="mt-1 space-y-0.5">
                            {lida.ignorados.map((x, i) => <li key={i}><span className="text-white">{x.servico}</span>: “{x.valor}” — {x.motivo}</li>)}
                          </ul>
                        </details>
                      )}
                      <p className="text-[11px] text-muted">Situação: “fechado” só quando a planilha diz “fechado” ou “contrato ok”; “aguardando” para “contrato a assinar”; o resto entra em aberto. Contato/telefone não vêm da planilha.</p>
                    </div>
                  )}
                </div>

                <div>
                  <label className="flex items-center gap-2 text-xs text-white font-semibold cursor-pointer">
                    <input type="checkbox" checked={usarLine} onChange={(e) => setUsarLine(e.target.checked)} /> Lineup ({lida.lineup.length} na planilha)
                  </label>
                  {usarLine && line && (
                    <div className="mt-1.5 ml-5 space-y-1.5">
                      <select className={selCls} value={modoLine} onChange={(e) => setModoLine(e.target.value as Mescla)}>
                        <option value="mesclar">Mesclar: manter as atrações existentes (rider e situação) e ajustar horários</option>
                        <option value="substituir">Substituir o lineup inteiro pelo da planilha</option>
                      </select>
                      <p className="text-[11px] text-muted">
                        {modoLine === 'mesclar' ? `${line.resumo.novos} nova(s), ${line.resumo.atualizados} com horário ajustado.` : `O lineup atual (${info.lineup.length}) será trocado (anexos de rider serão perdidos).`}
                      </p>
                      <ul className="text-[11px] space-y-0.5">
                        {lida.lineup.map((l, i) => (
                          <li key={i} className="text-muted">
                            <span className="text-white">{l.inicio}–{l.fim}</span> {l.atracao} <span className={STATUS_COR[l.status]}>· {STATUS_ROTULO[l.status]}</span>
                            {l.obs && <span> · {l.obs}</span>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <p className="text-[11px] text-muted">O que a aba da planilha não traz (ex.: Pagantes, Bolsa Folia e Link de venda nas abas de baile) continua como está. Observações e horários de serviço da planilha aparecem aqui, mas não têm campo na aba.</p>

                <div className="flex justify-end gap-2 pt-1">
                  <button onClick={onFechar} className={`${btn} text-muted hover:text-white`}>Cancelar</button>
                  <button onClick={aplicar} className={`${btn} bg-accent text-white hover:opacity-90`}>Aplicar na aba</button>
                </div>
              </>
            )}

            {!lendo && !lida && erro && vinculo && (
              <div className="flex justify-end"><button onClick={() => void ler()} className={`${btn} border border-accent/40 text-accent hover:bg-accent/10`}>Tentar de novo</button></div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
