import { useState, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Projeto, ItemCusto, ItemCatalogo, TAP, Receitas, ConciliacaoEverest, CustoAdicional, InfoEvento } from '../types'
import { isCartaoPagamento, CARTOES_PAGAMENTO } from '../types'
import { formatBRL } from '../utils/formatters'
import { divisorPorFormando } from '../utils/calculos'
import { TAPForm } from '../components/projeto/TAPForm'
import { SecaoCusto } from '../components/projeto/SecaoCusto'
import { ResumoGeral } from '../components/projeto/ResumoGeral'
import { ProjectDashboard } from '../components/projeto/ProjectDashboard'
import { FinanceiroEverestTab } from '../components/projeto/FinanceiroEverestTab'
import { AbaInfoEvento } from '../components/projeto/AbaInfoEvento'
import { Header } from '../components/layout/Header'
import { BadgeEscola } from '../components/ui/Badge'
import { useAuth } from '../contexts/AuthContext'
import { gerarRelatorioPendencias } from '../lib/gerarRelatorioPendencias'
import { ArrowLeft, Save, Check, Loader, FileWarning, Boxes, CreditCard } from 'lucide-react'
import { useVisualNovo } from '../hooks/useVisualNovo'
import { ResumoGeralDRE } from '../components/projeto/ResumoGeralDRE'
import { DashboardPlanilha } from '../components/projeto/DashboardPlanilha'
import { SeletorProjeto } from '../components/projeto/SeletorProjeto'
import { TAPPlanilha } from '../components/projeto/TAPPlanilha'
import { AbaAcompAtendimento } from '../components/projeto/AbaAcompAtendimento'
import { padronizarCaixa } from '../utils/caixa'

interface ViewProjetoProps {
  projeto: Projeto
  bancoItens?: ItemCatalogo[]
  onUpdateTAP: (tap: TAP) => void
  onUpdateReceitas: (r: Receitas) => void
  onUpdateConciliacao: (c: ConciliacaoEverest) => void
  onUpdateCustosAdicionais: (items: CustoAdicional[]) => void
  onUpdateInfoEvento: (info: InfoEvento) => void
  onAddItem: (secaoId: string) => void
  onAddItemFromBanco: (secaoId: string, partial: Partial<ItemCusto>) => void
  onUpdateItem: (secaoId: string, itemId: string, changes: Partial<ItemCusto>) => void
  onDeleteItem: (secaoId: string, itemId: string) => void
  onSalvar: () => Promise<void>
  fornecedoresSugeridos?: string[]
  /** Abas adicionais (ex.: espelho do Acomp. Atendimento) — entram logo depois da TAP. */
  abasExtras?: { id: string; label: string; conteudo: React.ReactNode }[]
  /** Troca o conteúdo de uma aba existente (ex.: { resumo: <ResumoGeralDRE …/> }). */
  abasSubstituir?: Partial<Record<'tap' | 'resumo' | 'dashboard', React.ReactNode>>
  /** Extras no cabeçalho (seletor de turma e botão do visual novo). */
  acoesExtras?: React.ReactNode
  /** Projeto como está no banco (o `projeto` pode vir com textos em "Título Com Iniciais" só para exibição). */
  projetoOriginal?: Projeto
  /** Lista para o seletor de turma do visual novo. */
  projetosLista?: Projeto[]
}

type SalvarEstado = 'idle' | 'saving' | 'saved' | 'error'

function ViewProjetoInterno({
  projeto,
  bancoItens = [],
  onUpdateTAP,
  onUpdateReceitas,
  onUpdateConciliacao,
  onUpdateCustosAdicionais,
  onUpdateInfoEvento,
  onAddItem,
  onAddItemFromBanco,
  onUpdateItem,
  onDeleteItem,
  onSalvar,
  fornecedoresSugeridos = [],
  abasExtras = [],
  abasSubstituir = {},
  acoesExtras,
  projetoOriginal,
}: ViewProjetoProps) {
  const navigate = useNavigate()
  const { isAdmin } = useAuth()
  const [abaAtiva, setAbaAtiva] = useState<string>('tap')
  const [salvarEstado, setSalvarEstado] = useState<SalvarEstado>('idle')

  async function handleSalvar() {
    setSalvarEstado('saving')
    try {
      await onSalvar()
      setSalvarEstado('saved')
      setTimeout(() => setSalvarEstado('idle'), 2000)
    } catch {
      setSalvarEstado('error')
      setTimeout(() => setSalvarEstado('idle'), 3000)
    }
  }

  const abas = [
    { id: 'tap', label: 'TAP' },
    ...abasExtras.map((a) => ({ id: a.id, label: a.label })),
    ...projeto.secoes.map((s) => ({ id: s.id, label: s.numero })),
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'resumo', label: 'Resumo Geral' },
    { id: 'financeiro-everest', label: 'Financeiro Everest' },
    { id: 'info-evento', label: 'Info do Evento' },
  ]

  // Custos de "Estoque Alliance" (bebidas do próprio estoque, lançadas à mão):
  // agrega itens de todas as seções cujo fornecedor contém "estoque".
  const estoqueAlliance = useMemo(() => {
    const itens: ItemCusto[] = []
    for (const s of projeto.secoes) for (const it of s.itens)
      if ((it.fornecedor || '').toLowerCase().includes('estoque')) itens.push(it)
    return { itens, pago: itens.reduce((s, i) => s + (i.valorPago || 0), 0) }
  }, [projeto])

  // Pago no cartão: agrega o valorPago por cartão (statusPagamento "cartão *") em todas as seções.
  const cartoesPago = useMemo(() => {
    const map = new Map<string, { valor: number; n: number }>()
    for (const s of projeto.secoes) for (const it of s.itens) {
      if (!isCartaoPagamento(it.statusPagamento)) continue
      const v = it.valorPago || 0
      if (v <= 0) continue
      const acc = map.get(it.statusPagamento) ?? { valor: 0, n: 0 }
      acc.valor += v; acc.n += 1
      map.set(it.statusPagamento, acc)
    }
    const total = [...map.values()].reduce((s, x) => s + x.valor, 0)
    return { map, total }
  }, [projeto])

  const handleUpdateItem = useCallback(
    (secaoId: string, itemId: string, changes: Partial<ItemCusto>) => {
      onUpdateItem(secaoId, itemId, changes)
    },
    [onUpdateItem],
  )

  const titulo = projeto.tap.turma || projeto.tap.instituicao || `Projeto #${projeto.id.slice(0, 6)}`

  const salvarBtn = {
    idle:   { label: 'Salvar',  icon: <Save size={15} />,   cls: 'btn-primary' },
    saving: { label: 'Salvando…', icon: <Loader size={15} className="animate-spin" />, cls: 'bg-surface-2 text-text-muted px-4 py-2 rounded-lg text-sm font-medium cursor-not-allowed' },
    saved:  { label: 'Salvo!',  icon: <Check size={15} />,  cls: 'bg-success text-white px-4 py-2 rounded-lg text-sm font-medium' },
    error:  { label: 'Erro ao salvar', icon: null, cls: 'bg-danger text-white px-4 py-2 rounded-lg text-sm font-medium' },
  }[salvarEstado]

  return (
    <div>
      <Header
        title={titulo}
        subtitle={`${projeto.tap.instituicao} — ${projeto.tap.anoRealizacao}`}
        actions={
          <>
            {acoesExtras}
            <BadgeEscola tipo={projeto.tap.tipoEscola} />
            <button
              className="btn-secondary flex items-center gap-2"
              onClick={() => gerarRelatorioPendencias(projetoOriginal ?? projeto)}
              title="Gerar PDF com itens ainda não fechados (estimado/orçando) para enviar à produção"
            >
              <FileWarning size={15} /> Relatório Pendências
            </button>
            <button className="btn-secondary flex items-center gap-2" onClick={() => navigate('/projetos')}>
              <ArrowLeft size={15} /> Projetos
            </button>
            {isAdmin && (
              <button
                className={`flex items-center gap-2 ${salvarBtn.cls}`}
                onClick={handleSalvar}
                disabled={salvarEstado === 'saving'}
              >
                {salvarBtn.icon}
                {salvarBtn.label}
              </button>
            )}
          </>
        }
      />

      {/* Abas */}
      <div className="flex gap-1 mb-5 overflow-x-auto pb-1">
        {abas.map((aba) => {
          const secao = projeto.secoes.find((s) => s.id === aba.id)
          const label = secao ? `${secao.numero} ${secao.nome.split(' ').slice(1, 3).join(' ')}` : aba.label
          const temDivergencia = secao?.itens.some((i) => i.divergenciaTotais)
          return (
            <button
              key={aba.id}
              onClick={() => setAbaAtiva(aba.id)}
              className={`relative px-3 py-2.5 sm:py-1.5 rounded-inner text-xs font-medium whitespace-nowrap transition-colors ${
                abaAtiva === aba.id
                  ? 'bg-primary text-white'
                  : 'bg-surface text-text-muted hover:text-text-main hover:bg-surface-2'
              }`}
            >
              {label}
              {temDivergencia && (
                <span
                  style={{ width: 6, height: 6, borderRadius: '50%', background: '#EA580C', display: 'inline-block', marginLeft: 5, verticalAlign: 'middle' }}
                  title="Esta seção tem itens com divergência de totais"
                />
              )}
            </button>
          )
        })}
      </div>

      {/* Card Estoque Alliance (bebidas do próprio estoque, lançadas à mão) */}
      {estoqueAlliance.itens.length > 0 && (
        <div className="bg-surface-2 border border-white/10 rounded-lg p-4 mb-5">
          <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
            <h3 className="text-text-main font-semibold text-sm flex items-center gap-2">
              <Boxes size={16} className="text-primary" /> Estoque Alliance
            </h3>
            <span className="text-[11px] text-text-muted">{estoqueAlliance.itens.length} item(ns) — bebidas do próprio estoque</span>
          </div>
          <p className="text-2xl font-bold text-text-main">{formatBRL(estoqueAlliance.pago)}</p>
          <p className="text-[11px] text-text-muted mb-2">custo total (pago) das bebidas do estoque neste projeto</p>
          <div>
            {estoqueAlliance.itens.map((it) => (
              <div key={it.id} className="flex items-center justify-between text-xs border-t border-white/8 py-1">
                <span className="text-text-main/80 truncate">{it.item || '(sem nome)'}</span>
                <span className="text-text-muted shrink-0">{formatBRL(it.valorPago || 0)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Card Pago no Cartão (cartões da Alliance — entra no Everest só na fatura) */}
      {cartoesPago.total > 0 && (
        <div className="bg-surface-2 border border-white/10 rounded-lg p-4 mb-5">
          <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
            <h3 className="text-text-main font-semibold text-sm flex items-center gap-2">
              <CreditCard size={16} className="text-primary" /> Pago no Cartão
            </h3>
            <span className="text-[11px] text-text-muted">entra no Everest só quando a fatura fecha</span>
          </div>
          <p className="text-2xl font-bold text-text-main">{formatBRL(cartoesPago.total)}</p>
          <p className="text-[11px] text-text-muted mb-2">total pago em cartões da Alliance neste projeto</p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {CARTOES_PAGAMENTO.filter((c) => cartoesPago.map.has(c.status)).map((c) => {
              const d = cartoesPago.map.get(c.status)!
              return (
                <div key={c.status} className="rounded border border-white/10 p-2">
                  <p className="text-[11px] text-text-muted flex items-center gap-1.5 mb-0.5">
                    <span className="w-2.5 h-2.5 rounded-sm inline-block shrink-0" style={{ background: c.cor }} /> {c.label}
                  </p>
                  <p className="text-sm font-bold text-text-main">{formatBRL(d.valor)}</p>
                  <p className="text-[10px] text-text-muted">{d.n} {d.n === 1 ? 'item' : 'itens'}</p>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {abaAtiva === 'tap' && abasSubstituir.tap}

      {abaAtiva === 'tap' && !abasSubstituir.tap && (
        <TAPForm
          tap={projeto.tap}
          onChange={onUpdateTAP}
          totalConvidadosAtual={projeto.totalConvidadosAtual}
          isRealizado={projeto.status === 'realizado'}
        />
      )}

      {abasExtras.map((a) => (abaAtiva === a.id ? <div key={a.id}>{a.conteudo}</div> : null))}

      {projeto.secoes.map((secao) =>
        abaAtiva === secao.id ? (
          <SecaoCusto
            key={secao.id}
            secao={secao}
            qtdFormandos={divisorPorFormando(projeto.tap)}
            bancoItens={bancoItens}
            onAddItem={() => onAddItem(secao.id)}
            onAddItemFromBanco={(partial) => onAddItemFromBanco(secao.id, partial)}
            onUpdateItem={(itemId, changes) => handleUpdateItem(secao.id, itemId, changes)}
            onDeleteItem={(itemId) => onDeleteItem(secao.id, itemId)}
            fornecedoresSugeridos={fornecedoresSugeridos}
          />
        ) : null,
      )}

      {abaAtiva === 'dashboard' && (abasSubstituir.dashboard ?? <ProjectDashboard projeto={projeto} />)}

      {abaAtiva === 'resumo' && abasSubstituir.resumo}

      {abaAtiva === 'resumo' && !abasSubstituir.resumo && (
        <ResumoGeral
          projeto={projeto}
          onUpdateReceitas={onUpdateReceitas}
          onUpdateConciliacao={onUpdateConciliacao}
          onUpdateCustosAdicionais={onUpdateCustosAdicionais}
        />
      )}

      {abaAtiva === 'financeiro-everest' && (
        <FinanceiroEverestTab projeto={projeto} />
      )}

      {abaAtiva === 'info-evento' && (
        <AbaInfoEvento projeto={projeto} onChange={onUpdateInfoEvento} isAdmin={isAdmin} />
      )}
    </div>
  )
}

// ── Wrapper: aplica o "visual novo" (opt-in, por navegador) sem mexer na lógica da tela ──────────────
// Desligado: renderiza exatamente a tela de sempre. Ligado: fundo claro/Montserrat, Resumo Geral no
// formato da planilha (somente leitura), Dashboard novo e seletor de turma agrupado. Os textos viram
// "Título Com Iniciais" só na exibição — as edições continuam gravando só o campo alterado.
function projetoComCaixaPadrao(p: Projeto): Projeto {
  return {
    ...p,
    secoes: p.secoes.map((s) => ({
      ...s,
      itens: s.itens.map((i) => ({
        ...i,
        area: padronizarCaixa(i.area || ''),
        subcategoria: padronizarCaixa(i.subcategoria || ''),
        item: padronizarCaixa(i.item || ''),
        fornecedor: padronizarCaixa(i.fornecedor || ''),
      })),
    })),
  }
}

export function ViewProjeto(props: ViewProjetoProps) {
  const [visualNovo, setVisualNovo] = useVisualNovo()
  const { isAdmin } = useAuth()
  const navigate = useNavigate()
  const { projeto, projetosLista } = props
  const projetoV = useMemo(() => (visualNovo ? projetoComCaixaPadrao(projeto) : projeto), [visualNovo, projeto])

  const toggle = (
    <button
      className="btn-secondary flex items-center gap-2"
      onClick={() => setVisualNovo(!visualNovo)}
      title={visualNovo ? 'Voltar ao visual clássico' : 'Ativar o visual novo (fundo claro, estilo planilha)'}
    >
      {visualNovo ? 'Visual clássico' : 'Visual novo'}
    </button>
  )
  const seletor = visualNovo && projetosLista && projetosLista.length > 1
    ? <SeletorProjeto projetos={projetosLista} atualId={projeto.id} onChange={(id) => navigate(`/projetos/${id}`)} />
    : null

  if (!visualNovo) {
    return <ViewProjetoInterno key={projeto.id} {...props} acoesExtras={toggle} />
  }

  const substituir: ViewProjetoProps['abasSubstituir'] = {
    tap: (
      <TAPPlanilha
        tap={projeto.tap}
        onChange={props.onUpdateTAP}
        totalConvidadosAtual={projeto.totalConvidadosAtual}
        isRealizado={projeto.status === 'realizado'}
      />
    ),
    resumo: (
      <div className="space-y-3">
        <ResumoGeralDRE projeto={projetoV} mostrarFee={isAdmin} />
        {isAdmin && (
          <p className="text-[11px] text-[#64707f]">
            Este resumo é somente leitura (espelha a planilha). Para editar receitas ou custos adicionais aqui no app, volte ao visual clássico pelo botão no topo.
          </p>
        )}
      </div>
    ),
    dashboard: <DashboardPlanilha projeto={projetoV} />,
    ...props.abasSubstituir,
  }
  return (
    <div className="visual-novo modo-planilha">
      <ViewProjetoInterno
        key={projeto.id}
        {...props}
        projeto={projetoV}
        projetoOriginal={projeto}
        abasSubstituir={substituir}
        abasExtras={[
          { id: 'acomp', label: 'Acomp. Atendimento', conteudo: <AbaAcompAtendimento projetoId={projeto.id} sheetsUrl={projeto.sheetsUrl} /> },
          ...(props.abasExtras ?? []),
        ]}
        acoesExtras={<>{seletor}{toggle}</>}
      />
    </div>
  )
}
