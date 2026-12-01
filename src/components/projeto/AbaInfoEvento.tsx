import React, { useRef, useState } from 'react'
import { Calendar, Music, Users, Plus, Trash2, Paperclip, X, FileUp, Sheet } from 'lucide-react'
import { ModalImportarOs } from './ModalImportarOs'
import { ModalPlanilhaEvento } from './ModalPlanilhaEvento'
import type { Projeto, InfoEvento, FornecedorStatus, NotaFiscal } from '../../types'
import { statusFornecedor, lineupView } from '../../types'

// Anexo de arquivo (rider) — guarda base64 no próprio registro do lineup.
const RiderAnexo: React.FC<{ rider?: NotaFiscal; onChange: (nf?: NotaFiscal) => void; readOnly?: boolean }> = ({ rider, onChange, readOnly }) => {
  const ref = useRef<HTMLInputElement>(null)
  const [erro, setErro] = useState('')
  function handle(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return
    if (file.size > 4 * 1024 * 1024) { setErro('Máx 4MB'); setTimeout(() => setErro(''), 3000); return }
    const r = new FileReader()
    r.onload = () => onChange({ nome: file.name, tipo: file.type, dados: r.result as string, tamanho: file.size })
    r.readAsDataURL(file); e.target.value = ''
  }
  function ver() {
    if (!rider) return
    const w = window.open()
    if (w) w.document.write(rider.tipo === 'application/pdf'
      ? `<iframe src="${rider.dados}" width="100%" height="100%" style="border:none"></iframe>`
      : `<img src="${rider.dados}" style="max-width:100%" />`)
  }
  if (rider) return (
    <div className="flex items-center gap-1">
      <span className="text-[10px] text-success truncate max-w-[110px] cursor-pointer hover:underline" title={rider.nome} onClick={ver}>{rider.nome}</span>
      {!readOnly && (
        <button onClick={() => onChange(undefined)} className="text-muted hover:text-danger shrink-0" title="Remover"><X className="w-3 h-3" /></button>
      )}
    </div>
  )
  if (readOnly) return <span className="text-[10px] text-muted/50 italic">—</span>
  return (
    <>
      <button onClick={() => ref.current?.click()} className="flex items-center gap-1 text-[10px] text-muted hover:text-accent border border-dashed border-bordercol hover:border-accent/50 rounded px-1.5 py-1 transition-colors">
        <Paperclip className="w-3 h-3" /> Rider{erro && <span className="text-danger ml-1">{erro}</span>}
      </button>
      <input ref={ref} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="hidden" onChange={handle} />
    </>
  )
}

const STATUS_LABEL: Record<FornecedorStatus, string> = {
  aberto: 'em aberto', aguardando: 'aguardando assinatura', fechado: 'fechado',
}
const STATUS_COR: Record<FornecedorStatus, string> = {
  aberto: 'text-muted border-bordercol',
  aguardando: 'text-warning border-warning/30 bg-warning/10',
  fechado: 'text-success border-success/30 bg-success/10',
}

// celular: cartão de 2 colunas (grid grid-cols-2 na linha); tela larga (lg): uma linha de tabela
const GRADE_FORN = 'lg:grid lg:grid-cols-[1.1fr_2.1fr_6.5rem_8.5rem_6.5rem_7.5rem_1.5rem] lg:items-center gap-2'

export const INFO_EVENTO_VAZIO: InfoEvento = {
  nomeEvento: '', tipo: '', data: '', diaSemana: '', local: '', horario: '', tematica: '',
  totalConvidados: '', formandos: '', pagantes: '', bolsaFolia: '', dataAdimplencia: '',
  vendaDeConvite: '', fornecedores: [], lineup: [], linkVenda: null,
}

interface Props {
  projeto: Projeto
  onChange: (info: InfoEvento) => void
  isAdmin: boolean
}

const CAMPOS: [keyof InfoEvento, string][] = [
  ['data', 'Data'], ['diaSemana', 'Dia da semana'], ['local', 'Local'], ['horario', 'Horário'],
  ['tematica', 'Temática'], ['totalConvidados', 'Total de convidados'], ['formandos', 'Formandos'],
  ['pagantes', 'Pagantes'], ['bolsaFolia', 'Bolsa Folia'], ['dataAdimplencia', 'Adimplência'],
  ['vendaDeConvite', 'Venda de Convite'],
]

export const AbaInfoEvento: React.FC<Props> = ({ projeto, onChange, isAdmin }) => {
  const info = projeto.infoEvento ?? INFO_EVENTO_VAZIO
  const [importando, setImportando] = useState(false)
  const [planilha, setPlanilha] = useState<null | 'vincular' | 'ler'>(null)
  const upd =(patch: Partial<InfoEvento>) => onChange({ ...info, ...patch })

  const inputCls = 'w-full bg-surface border border-bordercol rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-accent transition-colors'
  const labelCls = 'block text-[11px] text-muted mb-1'

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-xs text-muted">Preencha as informações do evento.</p>
        {isAdmin && (
          <div className="flex items-center gap-2 flex-wrap">
            {info.planilhaEvento ? (
              <>
                <button onClick={() => setPlanilha('ler')} title={`Aba vinculada: ${info.planilhaEvento.titulo}${info.planilhaEvento.lidoEm ? ` · lida em ${new Date(info.planilhaEvento.lidoEm).toLocaleDateString('pt-BR')}` : ''}`}
                  className="flex items-center gap-1.5 text-xs text-accent border border-accent/40 hover:bg-accent/10 rounded-lg px-3 py-1.5 transition-colors">
                  <Sheet className="w-3.5 h-3.5" /> Ler da planilha
                </button>
                <button onClick={() => setPlanilha('vincular')} className="text-[11px] text-muted hover:text-accent underline">trocar aba</button>
              </>
            ) : (
              <button onClick={() => setPlanilha('vincular')} className="flex items-center gap-1.5 text-xs text-accent border border-accent/40 hover:bg-accent/10 rounded-lg px-3 py-1.5 transition-colors">
                <Sheet className="w-3.5 h-3.5" /> Vincular planilha
              </button>
            )}
            <button onClick={() => setImportando(true)} className="flex items-center gap-1.5 text-xs text-accent border border-accent/40 hover:bg-accent/10 rounded-lg px-3 py-1.5 transition-colors">
              <FileUp className="w-3.5 h-3.5" /> Importar OS (PDF)
            </button>
          </div>
        )}
      </div>
      {info.planilhaEvento && isAdmin && (
        <p className="text-[11px] text-muted -mt-2">
          Vinculado à aba <span className="text-white">{info.planilhaEvento.titulo}</span> da planilha de eventos
          {info.planilhaEvento.lidoEm ? ` · última leitura em ${new Date(info.planilhaEvento.lidoEm).toLocaleDateString('pt-BR')}` : ' · ainda não lida'}.
        </p>
      )}
      {importando && <ModalImportarOs projeto={projeto} info={info} onAplicar={(novo) => { onChange(novo); setImportando(false) }} onFechar={() => setImportando(false)} />}
      {planilha && <ModalPlanilhaEvento projeto={projeto} info={info} modo={planilha} onSalvar={onChange} onAplicar={(novo) => { onChange(novo); setPlanilha(null) }} onFechar={() => setPlanilha(null)} />}

      {/* Dados gerais */}
      <div className="bg-surface-2 border border-bordercol rounded-card p-5">
        <h3 className="text-white font-semibold text-sm mb-3 flex items-center gap-2"><Calendar className="w-4 h-4 text-accent" /> Dados do Evento</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {CAMPOS.map(([campo, label]) => {
            // Data e Total de convidados vêm do TAP/cabeçalho do projeto — não redigitar.
            const doCabecalho = campo === 'data'
              ? (projeto.tap.dataEvento ? projeto.tap.dataEvento.slice(0, 10).split('-').reverse().join('/') : '')
              : campo === 'totalConvidados' ? String(projeto.totalConvidadosAtual || '') : null
            if (doCabecalho !== null) return (
              <div key={campo}>
                <label className={labelCls}>{label} <span className="text-[9px] text-muted/50">· do cabeçalho</span></label>
                <input className={`${inputCls} opacity-60 cursor-not-allowed`} value={doCabecalho} readOnly title="Vem do TAP / sincronização do projeto (edite lá)" />
              </div>
            )
            return (
              <div key={campo}>
                <label className={labelCls}>{label}</label>
                <input className={inputCls} value={String(info[campo] ?? '')} readOnly={!isAdmin} onChange={e => upd({ [campo]: e.target.value } as Partial<InfoEvento>)} />
              </div>
            )
          })}
          <div className="sm:col-span-2 lg:col-span-3">
            <label className={labelCls}>Link de venda</label>
            <input className={inputCls} value={info.linkVenda ?? ''} readOnly={!isAdmin} onChange={e => upd({ linkVenda: e.target.value || null })} placeholder="https://..." />
          </div>
        </div>
      </div>

      {/* Lineup */}
      <div className="bg-surface-2 border border-bordercol rounded-card p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-white font-semibold text-sm flex items-center gap-2"><Music className="w-4 h-4 text-accent" /> Lineup Artístico</h3>
          {isAdmin && (
            <button onClick={() => upd({ lineup: [...info.lineup, { atracao: '', horarioInicio: '', horarioTermino: '', status: 'aberto' }] })}
              className="flex items-center gap-1 text-xs text-accent hover:underline"><Plus className="w-3.5 h-3.5" /> linha</button>
          )}
        </div>
        <div className="space-y-2">
          {info.lineup.length === 0 && <p className="text-xs text-muted">Sem atrações ainda.</p>}
          {info.lineup.map((l, i) => {
            const v = lineupView(l)
            const setL = (patch: Partial<typeof l>) => upd({ lineup: info.lineup.map((x, j) => j === i ? { ...x, ...patch } : x) })
            return (
              <div key={i} className="border border-bordercol/50 rounded-lg p-3">
                <div className="flex items-end gap-2 flex-wrap">
                  <div className="flex-1 min-w-[140px] max-w-[420px]">
                    <label className={labelCls}>Atração</label>
                    <input className={inputCls} placeholder="Nome da atração" value={v.atracao} readOnly={!isAdmin} onChange={e => setL({ atracao: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelCls}>Início</label>
                    <input type="time" className={`${inputCls} w-28`} value={v.inicio} readOnly={!isAdmin} onChange={e => setL({ horarioInicio: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelCls}>Término</label>
                    <input type="time" className={`${inputCls} w-28`} value={v.termino} readOnly={!isAdmin} onChange={e => setL({ horarioTermino: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelCls}>Situação</label>
                    <select value={v.status} disabled={!isAdmin} onChange={e => setL({ status: e.target.value as FornecedorStatus })}
                      className={`text-[11px] font-medium border rounded px-2 py-2 w-full outline-none cursor-pointer disabled:cursor-not-allowed ${STATUS_COR[v.status]}`}>
                      {(['aberto', 'aguardando', 'fechado'] as FornecedorStatus[]).map(s => (
                        <option key={s} value={s} className="bg-surface text-white">{STATUS_LABEL[s]}</option>
                      ))}
                    </select>
                  </div>
                  <div className="min-w-[120px]">
                    <label className={labelCls}>Rider</label>
                    <div className="h-[38px] flex items-center"><RiderAnexo rider={l.rider} onChange={nf => setL({ rider: nf })} readOnly={!isAdmin} /></div>
                  </div>
                  {isAdmin && (
                    <button onClick={() => upd({ lineup: info.lineup.filter((_, j) => j !== i) })} className="text-muted hover:text-danger shrink-0 mb-2" title="Remover atração"><Trash2 className="w-4 h-4" /></button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Fornecedores */}
      <div className="bg-surface-2 border border-bordercol rounded-card p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-white font-semibold text-sm flex items-center gap-2"><Users className="w-4 h-4 text-accent" /> Fornecedores</h3>
          {isAdmin && (
            <button onClick={() => upd({ fornecedores: [...info.fornecedores, { categoria: '', fornecedor: '', status: 'aberto' }] })}
              className="flex items-center gap-1 text-xs text-accent hover:underline"><Plus className="w-3.5 h-3.5" /> fornecedor</button>
          )}
        </div>
        {info.fornecedores.length === 0 && <p className="text-xs text-muted">Nenhum fornecedor ainda.</p>}
        {info.fornecedores.length > 0 && (
          <div className="space-y-2">
            {/* cabeçalho da tabela (só em tela larga; no celular cada campo mostra o próprio rótulo) */}
            <div className={`hidden ${GRADE_FORN} px-0.5 text-[10px] uppercase tracking-wide text-muted`}>
              <span>Fornecedor</span><span>Serviço</span><span>Contato</span><span>Telefone</span><span>Chegada</span><span>Situação</span><span />
            </div>
            {info.fornecedores.map((f, i) => {
              const setF = (patch: Partial<typeof f>) => upd({ fornecedores: info.fornecedores.map((x, j) => j === i ? { ...x, ...patch } : x) })
              const campo = (rotulo: string, valor: string, placeholder: string, onCh: (v: string) => void, tipo = 'text') => (
                <label className="min-w-0 block">
                  <span className="mb-0.5 block text-[10px] text-muted lg:hidden">{rotulo}</span>
                  <input type={tipo} className={`${inputCls} min-w-0`} placeholder={placeholder} value={valor} readOnly={!isAdmin} onChange={e => onCh(e.target.value)} />
                </label>
              )
              return (
                <div key={i} className={`grid grid-cols-2 ${GRADE_FORN} rounded-lg border border-bordercol/50 p-2 lg:border-0 lg:p-0`}>
                  <div className="col-span-2 lg:col-span-1">{campo('Fornecedor', f.fornecedor, 'Fornecedor', v => setF({ fornecedor: v }))}</div>
                  <div className="col-span-2 lg:col-span-1">{campo('Serviço', f.categoria, 'Serviço', v => setF({ categoria: v }))}</div>
                  {campo('Contato', f.contato ?? '', 'Contato', v => setF({ contato: v }))}
                  {campo('Telefone', f.telefone ?? '', 'Telefone', v => setF({ telefone: v }), 'tel')}
                  {campo('Chegada', f.chegada ?? '', 'Chegada', v => setF({ chegada: v }))}
                  <label className="min-w-0 block">
                    <span className="mb-0.5 block text-[10px] text-muted lg:hidden">Situação</span>
                    <select value={statusFornecedor(f)} disabled={!isAdmin} onChange={e => setF({ status: e.target.value as FornecedorStatus })}
                      className={`w-full text-[11px] font-medium border rounded px-2 py-2.5 outline-none cursor-pointer disabled:cursor-not-allowed ${STATUS_COR[statusFornecedor(f)]}`}>
                      {(['aberto', 'aguardando', 'fechado'] as FornecedorStatus[]).map(s => (
                        <option key={s} value={s} className="bg-surface text-white">{STATUS_LABEL[s]}</option>
                      ))}
                    </select>
                  </label>
                  {isAdmin ? (
                    <button onClick={() => upd({ fornecedores: info.fornecedores.filter((_, j) => j !== i) })} className="col-span-2 flex items-center justify-end lg:col-span-1 lg:justify-center lg:self-end lg:pb-2.5 text-muted hover:text-danger shrink-0" title="Remover fornecedor"><Trash2 className="w-4 h-4" /></button>
                  ) : <span />}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
