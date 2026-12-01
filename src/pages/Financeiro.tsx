import { useState, useRef, useMemo } from 'react'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, PieChart, Pie, Cell, AreaChart, Area,
} from 'recharts'
import { Upload, Loader, TrendingUp, CreditCard, BarChart2, ChevronDown, ChevronRight, Table2, Search, ChevronLeft, FileDown, FileText, Package, Layers } from 'lucide-react'
import { useFinanceiro, type BoletimRecord, type CAPRecord, type DimensaoProjetoRecord } from '../hooks/useFinanceiro'
import { fmtCompact, tempoDesde, mesAno, nivelEnsino } from '../utils/parseFinanceiro'
import { useAuth } from '../contexts/AuthContext'
import { Toast } from '../components/ui/Toast'
import { KPICard } from '../components/dashboard/KPICard'
import { gerarRelatorioFinanceiro, capturarGraficos } from '../lib/gerarRelatorioFinanceiro'
import { gerarRelatorioProjeto } from '../lib/gerarRelatorioProjeto'
import { carregarLogoParaPdf } from '../lib/logoParaPdf'
import logoAlliance from '../assets/alliance-logo.png'

// ─── Constantes visuais ───────────────────────────────────────────
const C_RECEITA = '#00b894'
const C_DESPESA = '#e94560'
const C_AZUL    = '#0078d4'
const C_CORAL   = '#f97316'
const C_ROXO    = '#8B5CF6'
const CORES_MARGEM_ENSINO: Record<string, string> = { Superior: '#185FA5', 'Médio': '#3B6D11', Fundamental: '#854F0B' }
const CORES_CAT = ['#F59E0B', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316', '#06B6D4', '#84CC16', '#EF4444', '#A78BFA', '#34D399']

const ABAS = [
  { id: 'resultado',    label: 'Resultado Projetos', Icon: TrendingUp },
  { id: 'fluxo',        label: 'Fluxo de Caixa',      Icon: CreditCard },
  { id: 'despesas',     label: 'Controle de Despesas', Icon: BarChart2 },
  { id: 'contaGerencial', label: 'Conta Gerencial',   Icon: Layers },
  { id: 'fornecedores', label: 'Fornecedores',        Icon: Package },
  { id: 'dados',        label: 'Dados',                Icon: Table2 },
] as const
type AbaId = typeof ABAS[number]['id']

// ─── Tooltip reutilizável ─────────────────────────────────────────
function TTip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-surface border border-white/10 rounded-inner p-3 text-xs shadow-card">
      <p className="text-text-main font-medium mb-1">{label}</p>
      {payload.map(p => (
        <p key={p.name} className="text-text-muted">{p.name}: <span style={{ color: p.color }}>{fmtCompact(p.value)}</span></p>
      ))}
    </div>
  )
}

// ─── Aba 1: Resultado Projetos ────────────────────────────────────
function ResultadoProjetos({ boletim, cap, dimensaoProjetos, filtroProj }: { boletim: BoletimRecord[]; cap: CAPRecord[]; dimensaoProjetos: DimensaoProjetoRecord[]; filtroProj: string }) {
  const [ensinoAberto, setEnsinoAberto] = useState<Record<string, boolean>>({})
  const [instAberta, setInstAberta] = useState<Record<string, boolean>>({})

  const fp = filtroProj.toLowerCase()
  const boletimF = fp ? boletim.filter(r => (r.desc_centro_custo ?? '').toLowerCase().includes(fp)) : boletim
  const capF     = fp ? cap.filter(r => (r.desc_centro_custo ?? '').toLowerCase().includes(fp))     : cap

  const receitas    = boletimF.filter(r => r.tipo === 'RECEITA')
  const despesas    = boletimF.filter(r => r.tipo === 'DESPESA')
  const rendimentos = boletimF.filter(r => r.tipo === 'RENDIMENTO')

  // Despesas totais por projeto (CAP + Tarifas Boletim) — base do Resultado Total
  const despTotalPorProj: Record<string, number> = {}
  for (const i of capF) { const p = i.desc_centro_custo || ''; despTotalPorProj[p] = (despTotalPorProj[p] ?? 0) + (i.v_titulo ?? 0) }
  for (const i of boletimF) {
    if ((i.desc_conta_gerencial ?? '').toUpperCase() !== 'TARIFAS BANCARIAS') continue
    const p = i.desc_centro_custo || ''
    despTotalPorProj[p] = (despTotalPorProj[p] ?? 0) + (i.v_lancamento ?? 0)
  }

  // Resultado Caixa (só Boletim)
  const totalReceitas    = receitas.reduce((s, i) => s + (i.v_lancamento ?? 0), 0)
  const totalDespesas    = despesas.reduce((s, i) => s + (i.v_lancamento ?? 0), 0)
  const totalRendimentos = rendimentos.reduce((s, i) => s + (i.v_lancamento ?? 0), 0)
  // Receita em aberto (ainda não liquidada no Everest) NÃO entra no Resultado Caixa: a conta usa só o realizado
  const receitasAbertas = receitas.filter(r => r.situacao !== 'LIQUIDADO')
  const totalReceitasAberto = receitasAbertas.reduce((s, i) => s + (i.v_lancamento ?? 0), 0)
  const totalReceitasRecebido = totalReceitas - totalReceitasAberto
  const receitasRecebidas = receitas.filter(r => r.situacao === 'LIQUIDADO') // base dos visuais de resultado (donut, top 10, tabela)
  const resultado = totalReceitasRecebido - totalDespesas
  const margem = totalReceitasRecebido > 0 ? (resultado / totalReceitasRecebido) * 100 : 0
  const maiorAberto = receitasAbertas.reduce<BoletimRecord | null>((m, i) => (!m || (i.v_lancamento ?? 0) > (m.v_lancamento ?? 0) ? i : m), null)
  const dataBR = (iso: string | null | undefined) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : 'sem data' }

  // Resultado Total (CAP + Tarifas Boletim)
  const totalDespesasP = Object.values(despTotalPorProj).reduce((s, v) => s + v, 0)
  const resultadoP     = totalReceitas - totalDespesasP
  const margemP        = totalReceitas > 0 ? (resultadoP / totalReceitas) * 100 : 0

  const porAno: Record<string, { ano: string; receitas: number; despesas: number }> = {}
  for (const i of receitas) {
    const ano = i.d_competencia?.slice(0, 4); if (!ano) continue
    porAno[ano] ??= { ano, receitas: 0, despesas: 0 }
    porAno[ano].receitas += i.v_lancamento ?? 0
  }
  for (const i of capF) {
    const ano = i.d_competencia?.slice(0, 4); if (!ano) continue
    porAno[ano] ??= { ano, receitas: 0, despesas: 0 }
    porAno[ano].despesas += i.v_titulo ?? 0
  }
  for (const i of boletimF) {
    if ((i.desc_conta_gerencial ?? '').toUpperCase() !== 'TARIFAS BANCARIAS') continue
    const ano = i.d_competencia?.slice(0, 4); if (!ano) continue
    porAno[ano] ??= { ano, receitas: 0, despesas: 0 }
    porAno[ano].despesas += i.v_lancamento ?? 0
  }
  const dadosAnos = Object.values(porAno).sort((a, b) => a.ano.localeCompare(b.ano))

  // Margem % por ensino
  const porNivelMargem: Record<string, { receita: number; despesa: number }> = {}
  for (const i of receitasRecebidas) { const n = nivelEnsino(i.desc_centro_custo); porNivelMargem[n] ??= { receita: 0, despesa: 0 }; porNivelMargem[n].receita += i.v_lancamento ?? 0 }
  for (const [p, d] of Object.entries(despTotalPorProj)) { const n = nivelEnsino(p); porNivelMargem[n] ??= { receita: 0, despesa: 0 }; porNivelMargem[n].despesa += d }
  const donutMargem = Object.entries(porNivelMargem)
    .filter(([, v]) => v.receita > 0)
    .map(([name, { receita, despesa }]) => {
      const margemR = receita - despesa
      return { name, margemR, margemPct: (margemR / receita) * 100, value: Math.max(0, margemR) }
    })
    .sort((a, b) => b.margemR - a.margemR)

  // Receitas por conta gerencial
  const porConta: Record<string, number> = {}
  for (const i of receitas) { const c = i.desc_conta_gerencial || 'Outras'; porConta[c] = (porConta[c] ?? 0) + (i.v_lancamento ?? 0) }
  const totalConta = Object.values(porConta).reduce((s, v) => s + v, 0)
  const donutCat = Object.entries(porConta)
    .filter(([, v]) => v > 0)
    .map(([name, value]) => ({ name, value, pct: totalConta > 0 ? ((value / totalConta) * 100).toFixed(1) : '0' }))
    .sort((a, b) => b.value - a.value)

  const projMapTotal: Record<string, { receita: number; despesa: number }> = {}
  for (const i of receitasRecebidas) { projMapTotal[i.desc_centro_custo] ??= { receita: 0, despesa: 0 }; projMapTotal[i.desc_centro_custo].receita += i.v_lancamento ?? 0 }
  for (const [p, d] of Object.entries(despTotalPorProj)) { if (!p) continue; projMapTotal[p] ??= { receita: 0, despesa: 0 }; projMapTotal[p].despesa += d }
  const top10 = Object.entries(projMapTotal)
    .filter(([n]) => n)
    .map(([nome, { receita, despesa }]) => ({ nome, resultado: receita - despesa }))
    .sort((a, b) => b.resultado - a.resultado)
    .slice(0, 10)
  const maxRes = Math.abs(top10[0]?.resultado ?? 1) || 1

  const dimMapT: Record<string, { ensino: string; instituicao: string }> = {}
  for (const d of dimensaoProjetos) {
    if (d.nome_projeto) dimMapT[d.nome_projeto.trim()] = { ensino: normalizeEnsino(d.ensino), instituicao: d.instituicao.trim() }
  }
  const gruposTab: Record<string, Record<string, { receita: number; despesa: number; projetos: Record<string, { receita: number; despesa: number }> }>> = {}
  for (const [proj, { receita, despesa }] of Object.entries(projMapTotal)) {
    if (!proj) continue
    const dim = dimMapT[proj]
    const ensino = dim?.ensino || 'Outros'
    const inst   = dim?.instituicao || 'Outros'
    gruposTab[ensino] ??= {}
    gruposTab[ensino][inst] ??= { receita: 0, despesa: 0, projetos: {} }
    gruposTab[ensino][inst].receita += receita
    gruposTab[ensino][inst].despesa += despesa
    gruposTab[ensino][inst].projetos[proj] = { receita, despesa }
  }
  type TabelaProj  = { nome: string; receita: number; despesa: number }
  type TabelaInst  = { nome: string; receita: number; despesa: number; projetos: TabelaProj[] }
  type TabelaEnsino = { nome: string; receita: number; despesa: number; instituicoes: TabelaInst[] }
  const tabelaEnsinos: TabelaEnsino[] = [
    ...ORDEM_ENSINO.filter(e => gruposTab[e]),
    ...Object.keys(gruposTab).filter(e => !ORDEM_ENSINO.includes(e)),
  ].map(ensino => {
    const instMap = gruposTab[ensino]
    let eRec = 0, eDesp = 0
    const instituicoes: TabelaInst[] = Object.entries(instMap)
      .sort((a, b) => (b[1].receita - b[1].despesa) - (a[1].receita - a[1].despesa))
      .map(([nome, { receita, despesa, projetos }]) => {
        eRec += receita; eDesp += despesa
        return {
          nome, receita, despesa,
          projetos: Object.entries(projetos)
            .sort((a, b) => (b[1].receita - b[1].despesa) - (a[1].receita - a[1].despesa))
            .map(([n, rv]) => ({ nome: n, receita: rv.receita, despesa: rv.despesa })),
        }
      })
    return { nome: ensino, receita: eRec, despesa: eDesp, instituicoes }
  })
  const totalGeralRec  = tabelaEnsinos.reduce((s, e) => s + e.receita, 0)
  const totalGeralDesp = tabelaEnsinos.reduce((s, e) => s + e.despesa, 0)

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Resultado Realizado */}
        <div className="card">
          <h3 className="text-text-main text-sm font-semibold mb-3 pb-2 border-b border-white/10">Resultado Caixa <span className="text-xs text-text-muted font-normal">Movimentos bancários realizados</span></h3>
          <div className="space-y-2.5">
            <div className="flex justify-between text-sm"><span className="text-text-muted">Receitas <span className="text-xs">(realizadas)</span></span><span className="font-semibold" style={{ color: C_RECEITA }}>{fmtCompact(totalReceitasRecebido)}</span></div>
            {totalReceitasAberto > 0.005 && (
              <div className="-mt-1 pl-3 space-y-1 text-xs" data-testid="receita-aberto">
                <div className="flex justify-between"><span style={{ color: C_CORAL }}>↳ a receber (em aberto) · {receitasAbertas.length} lanç. · fora da conta</span><span className="font-semibold" style={{ color: C_CORAL }}>{fmtCompact(totalReceitasAberto)}</span></div>
                {maiorAberto && (
                  <p className="text-[11px] text-text-muted leading-snug">
                    Maior em aberto: {fmtCompact(maiorAberto.v_lancamento ?? 0)} · venc. {dataBR(maiorAberto.d_vencimento)}. O Resultado Total ao lado inclui esse valor.
                  </p>
                )}
              </div>
            )}
            <div className="flex justify-between text-sm"><span className="text-text-muted">Despesas</span><span className="font-semibold" style={{ color: C_DESPESA }}>{fmtCompact(totalDespesas)}</span></div>
            <div className="flex justify-between text-sm border-t border-white/10 pt-2"><span className="text-text-muted">Resultado</span><span className="font-bold" style={{ color: resultado >= 0 ? C_RECEITA : C_DESPESA }}>{fmtCompact(resultado)}</span></div>
            <div className="flex justify-between text-sm"><span className="text-text-muted">Margem</span><span className="font-bold" style={{ color: C_AZUL }}>{margem.toFixed(1)}%</span></div>
            {totalRendimentos > 0 && (
              <div className="flex justify-between text-sm border-t border-white/10 pt-2"><span className="text-text-muted">Rendimentos Financeiros</span><span className="font-semibold" style={{ color: C_ROXO }}>{fmtCompact(totalRendimentos)}</span></div>
            )}
          </div>
        </div>
        {/* Resultado Projetado */}
        <div className="card">
          <h3 className="text-text-main text-sm font-semibold mb-3 pb-2 border-b border-white/10">
            Resultado Total <span className="text-xs text-text-muted font-normal">Todos os lançamentos do ERP</span>
          </h3>
          <div className="space-y-2.5">
            <div className="flex justify-between text-sm"><span className="text-text-muted">Receitas</span><span className="font-semibold" style={{ color: C_RECEITA }}>{fmtCompact(totalReceitas)}</span></div>
            <div className="flex justify-between text-sm"><span className="text-text-muted">Despesas</span><span className="font-semibold" style={{ color: C_DESPESA }}>{fmtCompact(totalDespesasP)}</span></div>
            <div className="flex justify-between text-sm border-t border-white/10 pt-2"><span className="text-text-muted">Resultado</span><span className="font-bold" style={{ color: resultadoP >= 0 ? C_RECEITA : C_DESPESA }}>{fmtCompact(resultadoP)}</span></div>
            <div className="flex justify-between text-sm"><span className="text-text-muted">Margem</span><span className="font-bold" style={{ color: C_AZUL }}>{margemP.toFixed(1)}%</span></div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div className="card lg:col-span-2">
          <h3 className="text-text-main text-sm font-semibold mb-4">Receitas vs Despesas por Ano</h3>
          {dadosAnos.length > 0 ? (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={dadosAnos}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="ano" tick={{ fill: '#8892b0', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={v => fmtCompact(v as number)} tick={{ fill: '#8892b0', fontSize: 10 }} axisLine={false} tickLine={false} width={80} />
                <Tooltip content={<TTip />} />
                <Legend wrapperStyle={{ fontSize: 12, color: '#8892b0' }} />
                <Bar dataKey="receitas" name="Receitas" fill={C_RECEITA} radius={[4, 4, 0, 0]} />
                <Bar dataKey="despesas" name="Despesas" fill={C_DESPESA} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <EmptyChart />}
        </div>

        {/* Donut: Margem % por Ensino */}
        <div className="card">
          <h3 className="text-text-main text-sm font-semibold mb-3">Margem % por Ensino</h3>
          {donutMargem.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={150}>
                <PieChart>
                  <Pie data={donutMargem} cx="50%" cy="50%" innerRadius={42} outerRadius={65} paddingAngle={3} dataKey="value" labelLine={false}>
                    {donutMargem.map((d) => <Cell key={d.name} fill={CORES_MARGEM_ENSINO[d.name] ?? '#64748B'} />)}
                  </Pie>
                  <text x="50%" y="46%" textAnchor="middle" dominantBaseline="central" fill="#f0f0f0" fontSize={13} fontWeight="bold">{margemP.toFixed(1)}%</text>
                  <text x="50%" y="57%" textAnchor="middle" dominantBaseline="central" fill="#8892b0" fontSize={9}>Margem Geral</text>
                  <Tooltip formatter={(_v, _n, p) => [`${(p.payload as { margemPct: number }).margemPct.toFixed(1)}%`, p.name as string]} contentStyle={{ background: '#1e2235', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1.5 mt-2">
                {donutMargem.map((d) => (
                  <div key={d.name} className="flex items-center gap-2 text-xs">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: CORES_MARGEM_ENSINO[d.name] ?? '#64748B' }} />
                    <span className="text-text-muted flex-1">{d.name}</span>
                    <span className={`font-semibold ${d.margemPct >= 0 ? 'text-success' : 'text-danger'}`}>{d.margemPct.toFixed(1)}%</span>
                  </div>
                ))}
              </div>
            </>
          ) : <EmptyChart />}
        </div>

        {/* Donut: Receitas por Categoria */}
        <div className="card">
          <h3 className="text-text-main text-sm font-semibold mb-3">Receitas por Categoria</h3>
          {donutCat.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={150}>
                <PieChart>
                  <Pie data={donutCat} cx="50%" cy="50%" innerRadius={42} outerRadius={65} paddingAngle={2} dataKey="value" labelLine={false}>
                    {donutCat.map((_, i) => <Cell key={i} fill={CORES_CAT[i % CORES_CAT.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} contentStyle={{ background: '#1e2235', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1.5 mt-2 max-h-28 overflow-y-auto">
                {donutCat.map((d, i) => (
                  <div key={d.name} className="flex items-center gap-2 text-xs">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: CORES_CAT[i % CORES_CAT.length] }} />
                    <span className="text-text-muted flex-1 truncate" title={d.name}>{d.name}</span>
                    <span className="text-text-muted text-[10px] shrink-0">{d.pct}%</span>
                    <span className="text-text-main font-semibold shrink-0">{d.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
                  </div>
                ))}
              </div>
            </>
          ) : <EmptyChart />}
        </div>
      </div>

      <div className="card">
        <h3 className="text-text-main text-sm font-semibold mb-1">Top 10 Projetos por Resultado</h3>
        <p className="text-[11px] text-text-muted mb-3">Receita realizada (liquidada) menos despesas</p>
        {top10.length > 0 ? (
          <div className="space-y-3">
            {top10.map((p, idx) => {
              const pct = Math.max(0, (Math.abs(p.resultado) / maxRes) * 100)
              const cor = p.resultado >= 0 ? C_RECEITA : C_DESPESA
              return (
                <div key={p.nome}>
                  <div className="flex justify-between mb-1">
                    <span className="text-xs text-text-muted truncate flex-1 pr-3">{idx + 1}. {p.nome}</span>
                    <span className="text-xs font-semibold shrink-0" style={{ color: cor }}>{fmtCompact(p.resultado)}</span>
                  </div>
                  <div className="h-1.5 bg-black/30 rounded-full">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: cor, opacity: 0.75 }} />
                  </div>
                </div>
              )
            })}
          </div>
        ) : <EmptyChart />}
      </div>

      {/* Tabela Geral de Projetos */}
      {tabelaEnsinos.length > 0 && (
        <div className="card p-0 overflow-hidden">
          <div className="px-5 py-3 border-b border-white/10 text-text-main text-sm font-semibold">Tabela Geral de Projetos <span className="text-xs text-text-muted font-normal">receita realizada (liquidada){totalReceitasAberto > 0.005 ? ` · fora da conta: ${fmtCompact(totalReceitasAberto)} a receber em aberto` : ''}</span></div>
          <div className="flex items-center px-5 py-2.5 border-b border-white/10 bg-white/5 text-[11px] font-semibold text-text-muted uppercase tracking-wider">
            <span className="flex-1">Projeto / Instituição / Ensino</span>
            <span className="w-28 text-right shrink-0">Receita</span>
            <span className="w-28 text-right shrink-0">Despesa</span>
            <span className="w-28 text-right shrink-0">Resultado</span>
            <span className="w-20 text-right shrink-0">Margem %</span>
          </div>

          {tabelaEnsinos.map(ensino => {
            const cores = NIVEL_CORES[ensino.nome] ?? NIVEL_CORES['Outros']
            const eRes  = ensino.receita - ensino.despesa
            const eMarg = ensino.receita > 0 ? (eRes / ensino.receita) * 100 : 0
            const eAberto = !!ensinoAberto[ensino.nome]
            return (
              <div key={ensino.nome}>
                <button
                  onClick={() => setEnsinoAberto(p => ({ ...p, [ensino.nome]: !p[ensino.nome] }))}
                  className="w-full flex items-center px-5 py-3 text-left text-xs font-bold border-b border-white/10 hover:opacity-80 transition-opacity"
                  style={{ background: `${cores.forte}26`, borderLeft: `3px solid ${cores.forte}`, color: cores.claro }}
                >
                  <span className="flex items-center gap-2 flex-1 uppercase tracking-wider">
                    {eAberto ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    {ensino.nome}
                  </span>
                  <span className="w-28 text-right shrink-0">{fmtCompact(ensino.receita)}</span>
                  <span className="w-28 text-right shrink-0">{fmtCompact(ensino.despesa)}</span>
                  <span className="w-28 text-right shrink-0" style={{ color: eRes >= 0 ? C_RECEITA : C_DESPESA }}>{fmtCompact(eRes)}</span>
                  <span className="w-20 text-right shrink-0 font-semibold" style={{ color: eMarg >= 0 ? C_RECEITA : C_DESPESA }}>{eMarg.toFixed(1)}%</span>
                </button>

                {eAberto && ensino.instituicoes.map(inst => {
                  const ik     = `${ensino.nome}::${inst.nome}`
                  const iRes   = inst.receita - inst.despesa
                  const iMarg  = inst.receita > 0 ? (iRes / inst.receita) * 100 : 0
                  const iAberta = !!instAberta[ik]
                  return (
                    <div key={inst.nome}>
                      <button
                        onClick={() => setInstAberta(p => ({ ...p, [ik]: !p[ik] }))}
                        className="w-full flex items-center px-5 py-2.5 pl-10 text-left text-xs font-semibold border-b border-white/5 hover:opacity-80 transition-opacity"
                        style={{ background: `${cores.claro}12`, borderLeft: `2px solid ${cores.claro}`, color: cores.claro }}
                      >
                        <span className="flex items-center gap-2 flex-1 uppercase tracking-wide">
                          {iAberta ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                          {inst.nome}
                        </span>
                        <span className="w-28 text-right shrink-0">{fmtCompact(inst.receita)}</span>
                        <span className="w-28 text-right shrink-0">{fmtCompact(inst.despesa)}</span>
                        <span className="w-28 text-right shrink-0" style={{ color: iRes >= 0 ? C_RECEITA : C_DESPESA }}>{fmtCompact(iRes)}</span>
                        <span className="w-20 text-right shrink-0 font-semibold" style={{ color: iMarg >= 0 ? C_RECEITA : C_DESPESA }}>{iMarg.toFixed(1)}%</span>
                      </button>

                      {iAberta && inst.projetos.map(proj => {
                        const pRes  = proj.receita - proj.despesa
                        const pMarg = proj.receita > 0 ? (pRes / proj.receita) * 100 : 0
                        return (
                          <div key={proj.nome} className="flex items-center px-5 py-2 pl-16 text-xs border-b border-white/5 bg-black/15">
                            <span className="flex-1 truncate pr-3 text-text-main">{proj.nome}</span>
                            <span className="w-28 text-right shrink-0 text-text-muted">{fmtCompact(proj.receita)}</span>
                            <span className="w-28 text-right shrink-0 text-text-muted">{fmtCompact(proj.despesa)}</span>
                            <span className="w-28 text-right shrink-0 font-medium" style={{ color: pRes >= 0 ? C_RECEITA : C_DESPESA }}>{fmtCompact(pRes)}</span>
                            <span className="w-20 text-right shrink-0 font-semibold" style={{ color: pMarg >= 0 ? C_RECEITA : C_DESPESA }}>{pMarg.toFixed(1)}%</span>
                          </div>
                        )
                      })}
                    </div>
                  )
                })}
              </div>
            )
          })}

          {(() => {
            const totRes  = totalGeralRec - totalGeralDesp
            const totMarg = totalGeralRec > 0 ? (totRes / totalGeralRec) * 100 : 0
            return (
              <div className="flex items-center px-5 py-3 border-t border-white/15 bg-white/5 text-xs font-bold text-text-main">
                <span className="flex-1">Total Geral</span>
                <span className="w-28 text-right shrink-0">{fmtCompact(totalGeralRec)}</span>
                <span className="w-28 text-right shrink-0">{fmtCompact(totalGeralDesp)}</span>
                <span className="w-28 text-right shrink-0" style={{ color: totRes >= 0 ? C_RECEITA : C_DESPESA }}>{fmtCompact(totRes)}</span>
                <span className="w-20 text-right shrink-0" style={{ color: totMarg >= 0 ? C_RECEITA : C_DESPESA }}>{totMarg.toFixed(1)}%</span>
              </div>
            )
          })()}
        </div>
      )}
    </div>
  )
}

// ─── Aba 2: Fluxo de Caixa ────────────────────────────────────────
function FluxoCaixa({ cap: capRaw, filtroProj }: { cap: CAPRecord[]; filtroProj: string }) {
  const fp = filtroProj.toLowerCase().trim()
  const capProj = fp ? capRaw.filter(r => (r.desc_centro_custo ?? '').toLowerCase().includes(fp)) : capRaw

  const hoje     = new Date().toISOString().slice(0, 10)
  const anoAtual = new Date().getFullYear()
  const [de,  setDe]  = useState('2025-01-01')
  const [ate, setAte] = useState(`${anoAtual}-12-31`)

  const em7  = new Date(Date.now() + 7  * 86400000).toISOString().slice(0, 10)
  const em30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  const em90 = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)

  const cap = capProj.filter(i => {
    if (!i.d_vencimento) return true
    if (de  && i.d_vencimento < de)  return false
    if (ate && i.d_vencimento > ate) return false
    return true
  })

  const [expandidos, setExpandidos] = useState<Record<string, boolean>>({})
  const [expandidosProjetos, setExpandidosProjetos] = useState<Record<string, boolean>>({})
  const [expandidosContas, setExpandidosContas] = useState<Record<string, boolean>>({})

  const totalAberto  = cap.reduce((s, i) => s + (i.v_titulo ?? 0), 0)
  const totalVencido = cap.filter(i => i.d_vencimento && i.d_vencimento < hoje).reduce((s, i) => s + (i.v_titulo ?? 0), 0)
  const aVencer7     = cap.filter(i => i.d_vencimento && i.d_vencimento >= hoje && i.d_vencimento <= em7).reduce((s, i) => s + (i.v_titulo ?? 0), 0)
  const aVencer30    = cap.filter(i => i.d_vencimento && i.d_vencimento >= hoje && i.d_vencimento <= em30).reduce((s, i) => s + (i.v_titulo ?? 0), 0)

  const porMes: Record<string, { mes: string; sortKey: string; valor: number }> = {}
  for (const i of cap) {
    const key = mesAno(i.d_vencimento); if (!key || !i.d_vencimento) continue
    porMes[key] ??= { mes: key, sortKey: i.d_vencimento.slice(0, 7), valor: 0 }
    porMes[key].valor += i.v_titulo ?? 0
  }
  const dadosMes = Object.values(porMes).sort((a, b) => a.sortKey.localeCompare(b.sortKey))

  type FornMap = Record<string, number>
  type ContaFC = { total: number; fornecedores: FornMap }
  type ProjFC  = { total: number; contas: Record<string, ContaFC> }
  type MesFC   = { mes: string; sortKey: string; total: number; vencido: boolean; projetos: Record<string, ProjFC> }
  const pagPorMes: Record<string, MesFC> = {}
  for (const i of cap) {
    const key  = mesAno(i.d_vencimento); if (!key || !i.d_vencimento) continue
    const proj = i.desc_centro_custo     || '(sem projeto)'
    const g    = i.desc_conta_gerencial  || '(sem categoria)'
    const forn = i.fantasia_fornecedor   || '(sem fornecedor)'
    pagPorMes[key] ??= { mes: key, sortKey: i.d_vencimento.slice(0, 7), total: 0, vencido: i.d_vencimento < hoje, projetos: {} }
    pagPorMes[key].total += i.v_titulo ?? 0
    pagPorMes[key].projetos[proj] ??= { total: 0, contas: {} }
    pagPorMes[key].projetos[proj].total += i.v_titulo ?? 0
    pagPorMes[key].projetos[proj].contas[g] ??= { total: 0, fornecedores: {} }
    pagPorMes[key].projetos[proj].contas[g].total += i.v_titulo ?? 0
    pagPorMes[key].projetos[proj].contas[g].fornecedores[forn] = (pagPorMes[key].projetos[proj].contas[g].fornecedores[forn] ?? 0) + (i.v_titulo ?? 0)
  }
  const linhasPag = Object.values(pagPorMes).sort((a, b) => a.sortKey.localeCompare(b.sortKey))

  const ATALHOS = [
    { label: '2025',      de: '2025-01-01', ate: '2025-12-31' },
    { label: '2026',      de: '2026-01-01', ate: '2026-12-31' },
    { label: 'Próx. 30d', de: hoje,         ate: em30 },
    { label: 'Próx. 90d', de: hoje,         ate: em90 },
    { label: 'Tudo',      de: '',           ate: '' },
  ]

  return (
    <div className="space-y-5">
      <div className="card flex items-center gap-3 flex-wrap py-3">
        <span className="text-xs text-text-muted shrink-0 font-medium">Período:</span>
        <input type="date" value={de} onChange={e => setDe(e.target.value)}
          className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-text-main focus:outline-none focus:border-primary/50" />
        <span className="text-xs text-text-muted">até</span>
        <input type="date" value={ate} onChange={e => setAte(e.target.value)}
          className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-text-main focus:outline-none focus:border-primary/50" />
        <div className="flex gap-1.5 flex-wrap">
          {ATALHOS.map(({ label, de: d, ate: a }) => (
            <button key={label} onClick={() => { setDe(d); setAte(a) }}
              className="px-2.5 py-1 rounded text-[11px] bg-white/5 border border-white/10 text-text-muted hover:text-text-main hover:bg-white/10 transition-colors whitespace-nowrap">
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard title="Total em Aberto"    value={fmtCompact(totalAberto)}  color="#94a3b8" />
        <KPICard title="Total Vencido"      value={fmtCompact(totalVencido)} color={C_DESPESA} subtitle="ATIVO com data passada" />
        <KPICard title="A Vencer 7 dias"    value={fmtCompact(aVencer7)}    color="#f59e0b" />
        <KPICard title="A Vencer 30 dias"   value={fmtCompact(aVencer30)}   color={C_AZUL} />
      </div>

      <div className="card">
        <h3 className="text-text-main text-sm font-semibold mb-4">Total a Pagar por Mês (títulos ATIVO)</h3>
        {dadosMes.length > 0 ? (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={dadosMes}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="mes" tick={{ fill: '#8892b0', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={v => fmtCompact(v as number)} tick={{ fill: '#8892b0', fontSize: 10 }} axisLine={false} tickLine={false} width={80} />
              <Tooltip content={<TTip />} />
              <Bar dataKey="valor" name="A Pagar" fill={C_AZUL} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : <EmptyChart label="Nenhum título ATIVO com data de vencimento" />}
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="px-5 py-3 border-b border-white/10 text-text-main text-sm font-semibold">Pagamentos em Aberto por Mês</div>
        {linhasPag.length > 0 ? linhasPag.map(({ mes, total, vencido, projetos }) => (
          <div key={mes}>
            <button
              onClick={() => setExpandidos(p => ({ ...p, [mes]: !p[mes] }))}
              className="w-full flex items-center gap-2 px-5 py-3 text-left text-sm text-text-muted hover:bg-white/5 transition-colors border-b border-white/5"
            >
              {expandidos[mes] ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <span className="flex-1">{mes}</span>
              {vencido && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-500/15 text-red-400 mr-2">VENCIDO</span>}
              <span className={`font-semibold ${vencido ? 'text-danger' : 'text-text-main'}`}>{fmtCompact(total)}</span>
            </button>
            {expandidos[mes] && Object.entries(projetos).sort((a, b) => b[1].total - a[1].total).map(([proj, { total: pTotal, contas }]) => {
              const pk = `${mes}::${proj}`
              return (
                <div key={proj}>
                  <button
                    onClick={() => setExpandidosProjetos(p => ({ ...p, [pk]: !p[pk] }))}
                    className="w-full flex items-center gap-2 px-5 py-2 pl-10 text-left text-xs text-text-muted hover:bg-white/5 transition-colors border-b border-white/5 bg-black/20"
                  >
                    {expandidosProjetos[pk] ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                    <span className="flex-1 truncate">{proj}</span>
                    <span className={`font-medium ${vencido ? 'text-red-400' : 'text-text-main'}`}>{fmtCompact(pTotal)}</span>
                  </button>
                  {expandidosProjetos[pk] && Object.entries(contas).sort((a, b) => b[1].total - a[1].total).map(([conta, { total: cTotal, fornecedores }]) => {
                    const ck = `${mes}::${proj}::${conta}`
                    return (
                      <div key={conta}>
                        <button
                          onClick={() => setExpandidosContas(c => ({ ...c, [ck]: !c[ck] }))}
                          className="w-full flex items-center gap-2 px-5 py-2 pl-14 text-left text-xs text-text-muted hover:bg-white/5 transition-colors border-b border-white/5 bg-black/25"
                        >
                          {expandidosContas[ck] ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
                          <span className="flex-1 truncate">{conta}</span>
                          <span>{fmtCompact(cTotal)}</span>
                        </button>
                        {expandidosContas[ck] && Object.entries(fornecedores).sort((a, b) => b[1] - a[1]).map(([forn, fVal]) => (
                          <div key={forn} className="flex justify-between px-5 py-1.5 pl-20 text-xs text-text-muted border-b border-white/5 bg-black/35">
                            <span className="truncate flex-1 pr-3">{forn}</span>
                            <span className="shrink-0">{fmtCompact(fVal)}</span>
                          </div>
                        ))}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        )) : <div className="px-5 py-8 text-center text-text-muted text-sm">Nenhum título em aberto</div>}
      </div>
    </div>
  )
}

// ─── Aba 3: Controle de Despesas ──────────────────────────────────
const NIVEL_CORES: Record<string, { forte: string; claro: string }> = {
  'Superior':    { forte: '#185FA5', claro: '#B5D4F4' },
  'Médio':       { forte: '#3B6D11', claro: '#C0DD97' },
  'Fundamental': { forte: '#854F0B', claro: '#FAC775' },
  'Outros':      { forte: '#5F5E5A', claro: '#94A3B8' },
}
const ORDEM_ENSINO = ['Superior', 'Médio', 'Fundamental', 'Outros']

function normalizeEnsino(raw: string): string {
  const s = raw.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  if (s.includes('superior')) return 'Superior'
  if (s.includes('medio')) return 'Médio'
  if (s.includes('fundament')) return 'Fundamental'
  return raw.trim() || 'Outros'
}

function ControleDespesas({ boletim: boletimRaw, cap: capRaw, dimensaoProjetos, filtroProj }: {
  boletim: BoletimRecord[]
  cap: CAPRecord[]
  dimensaoProjetos: DimensaoProjetoRecord[]
  filtroProj: string
}) {
  const fp = filtroProj.toLowerCase().trim()

  // CAP é a fonte primária de despesas; Boletim entra apenas para TARIFAS BANCARIAS
  // (o parser do CAP exclui tarifas explicitamente, evitando dupla contagem)
  type DespNorm = {
    v_lancamento: number; situacao: string; desc_conta_gerencial: string
    desc_centro_custo: string; fantasia_cliente_fornecedor: string; d_competencia: string | null
  }
  const capF = fp ? capRaw.filter(r => (r.desc_centro_custo ?? '').toLowerCase().includes(fp)) : capRaw
  const tarifasF = boletimRaw.filter(r =>
    r.tipo === 'DESPESA' &&
    (r.desc_conta_gerencial ?? '').toUpperCase() === 'TARIFAS BANCARIAS' &&
    (!fp || (r.desc_centro_custo ?? '').toLowerCase().includes(fp))
  )
  const despesas: DespNorm[] = [
    ...capF.map(i => ({
      v_lancamento: i.v_titulo ?? 0,
      situacao: i.situacao,
      desc_conta_gerencial: i.desc_conta_gerencial,
      desc_centro_custo: i.desc_centro_custo,
      fantasia_cliente_fornecedor: i.fantasia_fornecedor,
      d_competencia: i.d_competencia,
    })),
    ...tarifasF.map(i => ({
      v_lancamento: i.v_lancamento ?? 0,
      situacao: i.situacao,
      desc_conta_gerencial: i.desc_conta_gerencial,
      desc_centro_custo: i.desc_centro_custo,
      fantasia_cliente_fornecedor: i.fantasia_cliente_fornecedor,
      d_competencia: i.d_competencia,
    })),
  ]
  const [expandidosEnsino, setExpandidosEnsino] = useState<Record<string, boolean>>({})
  const [expandidosInst, setExpandidosInst] = useState<Record<string, boolean>>({})
  const [expandidos, setExpandidos] = useState<Record<string, boolean>>({})
  const [expandidosContas, setExpandidosContas] = useState<Record<string, boolean>>({})

  const totalDespesas  = despesas.reduce((s, i) => s + (i.v_lancamento ?? 0), 0)
  const totalLiquidado = despesas.filter(i => i.situacao === 'LIQUIDADO').reduce((s, i) => s + (i.v_lancamento ?? 0), 0)
  const totalAberto    = despesas.filter(i => i.situacao === 'ATIVO').reduce((s, i) => s + (i.v_lancamento ?? 0), 0)

  const porGerencial: Record<string, number> = {}
  for (const i of despesas) { const g = i.desc_conta_gerencial || '(sem categoria)'; porGerencial[g] = (porGerencial[g] ?? 0) + (i.v_lancamento ?? 0) }
  const top10Ger = Object.entries(porGerencial).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, value]) => ({ name, value }))

  const porAno: Record<string, number> = {}
  for (const i of despesas) { const ano = i.d_competencia?.slice(0, 4); if (!ano) continue; porAno[ano] = (porAno[ano] ?? 0) + (i.v_lancamento ?? 0) }
  const dadosAno = Object.entries(porAno).sort((a, b) => a[0].localeCompare(b[0])).map(([ano, valor]) => ({ ano, valor }))

  const dimMap = useMemo(() => {
    const m: Record<string, { ensino: string; instituicao: string }> = {}
    for (const d of dimensaoProjetos) {
      if (d.nome_projeto) m[d.nome_projeto.trim()] = { ensino: normalizeEnsino(d.ensino), instituicao: d.instituicao.trim() }
    }
    return m
  }, [dimensaoProjetos])

  type ProjData = { total: number; contas: Record<string, { total: number; fornecedores: Record<string, number> }> }
  type GrupoInst = { total: number; projetos: Record<string, ProjData> }
  type GrupoEnsino = { total: number; instituicoes: Record<string, GrupoInst> }

  const grupos = useMemo(() => {
    const porProj: Record<string, ProjData> = {}
    for (const i of despesas) {
      const proj = i.desc_centro_custo    || '(sem projeto)'
      const g    = i.desc_conta_gerencial || '(sem categoria)'
      const forn = i.fantasia_cliente_fornecedor             || '(sem fornecedor)'
      porProj[proj] ??= { total: 0, contas: {} }
      porProj[proj].total += i.v_lancamento ?? 0
      porProj[proj].contas[g] ??= { total: 0, fornecedores: {} }
      porProj[proj].contas[g].total += i.v_lancamento ?? 0
      porProj[proj].contas[g].fornecedores[forn] = (porProj[proj].contas[g].fornecedores[forn] ?? 0) + (i.v_lancamento ?? 0)
    }

    const result: Record<string, GrupoEnsino> = {}
    for (const [proj, data] of Object.entries(porProj)) {
      if (!proj) continue
      const dim    = dimMap[proj]
      const ensino = dim?.ensino    || 'Outros'
      const inst   = dim?.instituicao || 'Outros'
      result[ensino] ??= { total: 0, instituicoes: {} }
      result[ensino].total += data.total
      result[ensino].instituicoes[inst] ??= { total: 0, projetos: {} }
      result[ensino].instituicoes[inst].total += data.total
      result[ensino].instituicoes[inst].projetos[proj] = data
    }
    return result
  }, [despesas, dimMap])

  const gruposOrdenados: [string, GrupoEnsino][] = [
    ...ORDEM_ENSINO.filter(e => grupos[e]).map(e => [e, grupos[e]] as [string, GrupoEnsino]),
    ...Object.entries(grupos).filter(([e]) => !ORDEM_ENSINO.includes(e)),
  ]

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KPICard title="Total Despesas"  value={fmtCompact(totalDespesas)}  color="#94a3b8" />
        <KPICard title="Total Liquidado" value={fmtCompact(totalLiquidado)} color={C_RECEITA} />
        <KPICard title="Total em Aberto" value={fmtCompact(totalAberto)}    color={C_CORAL} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card">
          <h3 className="text-text-main text-sm font-semibold mb-4">Top 10 Contas Gerenciais</h3>
          {top10Ger.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={top10Ger} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" horizontal={false} />
                <XAxis type="number" tickFormatter={v => fmtCompact(v as number)} tick={{ fill: '#8892b0', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" tick={{ fill: '#8892b0', fontSize: 10 }} axisLine={false} tickLine={false} width={130} />
                <Tooltip content={<TTip />} />
                <Bar dataKey="value" name="Valor" fill={C_CORAL} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <EmptyChart />}
        </div>

        <div className="card">
          <h3 className="text-text-main text-sm font-semibold mb-4">Evolução de Despesas por Ano</h3>
          {dadosAno.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={dadosAno}>
                <defs>
                  <linearGradient id="coralGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor={C_CORAL} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={C_CORAL} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="ano" tick={{ fill: '#8892b0', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={v => fmtCompact(v as number)} tick={{ fill: '#8892b0', fontSize: 10 }} axisLine={false} tickLine={false} width={80} />
                <Tooltip content={<TTip />} />
                <Area type="monotone" dataKey="valor" name="Despesas" stroke={C_CORAL} fill="url(#coralGrad)" strokeWidth={2} dot={{ fill: C_CORAL, r: 4 }} />
              </AreaChart>
            </ResponsiveContainer>
          ) : <EmptyChart />}
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="px-5 py-3 border-b border-white/10 text-text-main text-sm font-semibold">Despesas por Projeto</div>
        {gruposOrdenados.length > 0 ? gruposOrdenados.map(([ensino, { total: ensinoTotal, instituicoes }]) => {
          const cores = NIVEL_CORES[ensino] ?? NIVEL_CORES['Outros']
          const instSort = Object.entries(instituicoes).sort((a, b) => b[1].total - a[1].total)

          const ensinoHeader = (
            <button
              onClick={() => setExpandidosEnsino(p => ({ ...p, [ensino]: !p[ensino] }))}
              className="w-full flex items-center gap-2 px-5 py-3 text-left text-sm font-bold border-b border-white/10 hover:opacity-80 transition-opacity"
              style={{ background: `${cores.forte}26`, borderLeft: `3px solid ${cores.forte}`, color: cores.claro }}
            >
              {expandidosEnsino[ensino] ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <span className="flex-1 uppercase tracking-wider">{ensino}</span>
              <span>{fmtCompact(ensinoTotal)}</span>
            </button>
          )

          if (ensino === 'Outros') {
            const projMap: Record<string, ProjData> = {}
            for (const { projetos } of Object.values(instituicoes)) {
              for (const [proj, data] of Object.entries(projetos)) {
                projMap[proj] ??= { total: 0, contas: {} }
                projMap[proj].total += data.total
                for (const [conta, cData] of Object.entries(data.contas)) {
                  projMap[proj].contas[conta] ??= { total: 0, fornecedores: {} }
                  projMap[proj].contas[conta].total += cData.total
                  for (const [forn, fVal] of Object.entries(cData.fornecedores)) {
                    projMap[proj].contas[conta].fornecedores[forn] = (projMap[proj].contas[conta].fornecedores[forn] ?? 0) + fVal
                  }
                }
              }
            }
            const projSort = Object.entries(projMap).sort((a, b) => b[1].total - a[1].total)
            return (
              <div key={ensino}>
                {ensinoHeader}
                {expandidosEnsino[ensino] && projSort.map(([proj, { total: projTotal, contas }]) => (
                  <div key={proj}>
                    <button
                      onClick={() => setExpandidos(p => ({ ...p, [proj]: !p[proj] }))}
                      className="w-full flex items-center gap-2 px-5 py-2.5 pl-10 text-left text-xs text-text-muted hover:bg-white/5 transition-colors border-b border-white/5 bg-black/15"
                    >
                      {expandidos[proj] ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                      <span className="flex-1 truncate">{proj}</span>
                      <span className="font-medium text-text-main">{fmtCompact(projTotal)}</span>
                    </button>
                    {expandidos[proj] && Object.entries(contas).sort((a, b) => b[1].total - a[1].total).map(([conta, { total: cTotal, fornecedores }]) => {
                      const ck = `${proj}::${conta}`
                      return (
                        <div key={conta}>
                          <button
                            onClick={() => setExpandidosContas(p => ({ ...p, [ck]: !p[ck] }))}
                            className="w-full flex items-center gap-2 px-5 py-2 pl-14 text-left text-xs text-text-muted hover:bg-white/5 transition-colors border-b border-white/5 bg-black/20"
                          >
                            {expandidosContas[ck] ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
                            <span className="flex-1 truncate">{conta}</span>
                            <span>{fmtCompact(cTotal)}</span>
                          </button>
                          {expandidosContas[ck] && Object.entries(fornecedores).sort((a, b) => b[1] - a[1]).map(([forn, fVal]) => (
                            <div key={forn} className="flex justify-between px-5 py-1.5 pl-20 text-xs text-text-muted border-b border-white/5 bg-black/30">
                              <span className="truncate flex-1 pr-3">{forn}</span>
                              <span className="shrink-0">{fmtCompact(fVal)}</span>
                            </div>
                          ))}
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>
            )
          }

          return (
            <div key={ensino}>
              {ensinoHeader}
              {expandidosEnsino[ensino] && instSort.map(([inst, { total: instTotal, projetos }]) => {
                const ik = `${ensino}::${inst}`
                const projSort = Object.entries(projetos).sort((a, b) => b[1].total - a[1].total)
                return (
                  <div key={inst}>
                    <button
                      onClick={() => setExpandidosInst(p => ({ ...p, [ik]: !p[ik] }))}
                      className="w-full flex items-center gap-2 px-5 py-2.5 pl-10 text-left text-xs font-semibold border-b border-white/5 hover:opacity-80 transition-opacity"
                      style={{ background: `${cores.claro}12`, borderLeft: `2px solid ${cores.claro}`, color: cores.claro }}
                    >
                      {expandidosInst[ik] ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                      <span className="flex-1 uppercase tracking-wide">{inst}</span>
                      <span>{fmtCompact(instTotal)}</span>
                    </button>
                    {expandidosInst[ik] && projSort.map(([proj, { total: projTotal, contas }]) => (
                      <div key={proj}>
                        <button
                          onClick={() => setExpandidos(p => ({ ...p, [proj]: !p[proj] }))}
                          className="w-full flex items-center gap-2 px-5 py-2.5 pl-16 text-left text-xs text-text-muted hover:bg-white/5 transition-colors border-b border-white/5 bg-black/15"
                        >
                          {expandidos[proj] ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                          <span className="flex-1 truncate">{proj}</span>
                          <span className="font-medium text-text-main">{fmtCompact(projTotal)}</span>
                        </button>
                        {expandidos[proj] && Object.entries(contas).sort((a, b) => b[1].total - a[1].total).map(([conta, { total: cTotal, fornecedores }]) => {
                          const ck = `${proj}::${conta}`
                          return (
                            <div key={conta}>
                              <button
                                onClick={() => setExpandidosContas(p => ({ ...p, [ck]: !p[ck] }))}
                                className="w-full flex items-center gap-2 px-5 py-2 pl-20 text-left text-xs text-text-muted hover:bg-white/5 transition-colors border-b border-white/5 bg-black/20"
                              >
                                {expandidosContas[ck] ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
                                <span className="flex-1 truncate">{conta}</span>
                                <span>{fmtCompact(cTotal)}</span>
                              </button>
                              {expandidosContas[ck] && Object.entries(fornecedores).sort((a, b) => b[1] - a[1]).map(([forn, fVal]) => (
                                <div key={forn} className="flex justify-between px-5 py-1.5 pl-24 text-xs text-text-muted border-b border-white/5 bg-black/30">
                                  <span className="truncate flex-1 pr-3">{forn}</span>
                                  <span className="shrink-0">{fmtCompact(fVal)}</span>
                                </div>
                              ))}
                            </div>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>
          )
        }) : <div className="px-5 py-8 text-center text-text-muted text-sm">Nenhum dado disponível</div>}
      </div>
    </div>
  )
}

// ─── Aba: Conta Gerencial (prioriza conta gerencial, com filtro de período) ──
function ContaGerencial({ boletim: boletimRaw, cap: capRaw, filtroProj }: {
  boletim: BoletimRecord[]
  cap: CAPRecord[]
  filtroProj: string
}) {
  const fp = filtroProj.toLowerCase().trim()
  const [dataDe, setDataDe] = useState('')
  const [dataAte, setDataAte] = useState('')
  const [contaFiltro, setContaFiltro] = useState('')
  const [fornecedorFiltro, setFornecedorFiltro] = useState('')
  const [expandidosConta, setExpandidosConta] = useState<Record<string, boolean>>({})
  const [expandidosFornecedor, setExpandidosFornecedor] = useState<Record<string, boolean>>({})

  // Mesma mescla de CAP + tarifas do Boletim usada em "Controle de Despesas" —
  // mantém os totais consistentes entre as duas abas.
  type DespNorm = {
    v_lancamento: number; situacao: string; desc_conta_gerencial: string
    desc_centro_custo: string; fantasia_cliente_fornecedor: string; d_competencia: string | null
  }
  const capF = fp ? capRaw.filter(r => (r.desc_centro_custo ?? '').toLowerCase().includes(fp)) : capRaw
  const tarifasF = boletimRaw.filter(r =>
    r.tipo === 'DESPESA' &&
    (r.desc_conta_gerencial ?? '').toUpperCase() === 'TARIFAS BANCARIAS' &&
    (!fp || (r.desc_centro_custo ?? '').toLowerCase().includes(fp))
  )
  const despesasBase: DespNorm[] = [
    ...capF.map(i => ({
      v_lancamento: i.v_titulo ?? 0,
      situacao: i.situacao,
      desc_conta_gerencial: i.desc_conta_gerencial,
      desc_centro_custo: i.desc_centro_custo,
      fantasia_cliente_fornecedor: i.fantasia_fornecedor,
      d_competencia: i.d_competencia,
    })),
    ...tarifasF.map(i => ({
      v_lancamento: i.v_lancamento ?? 0,
      situacao: i.situacao,
      desc_conta_gerencial: i.desc_conta_gerencial,
      desc_centro_custo: i.desc_centro_custo,
      fantasia_cliente_fornecedor: i.fantasia_cliente_fornecedor,
      d_competencia: i.d_competencia,
    })),
  ]

  // Filtro de período por data de competência (string 'YYYY-MM-DD', comparável direto).
  const despesasPeriodo = despesasBase.filter(i => {
    if (dataDe && (!i.d_competencia || i.d_competencia < dataDe)) return false
    if (dataAte && (!i.d_competencia || i.d_competencia > dataAte)) return false
    return true
  })

  // Lista de contas gerenciais disponíveis pro seletor — reflete o período já filtrado.
  const contasDisponiveis = Array.from(new Set(despesasPeriodo.map(i => i.desc_conta_gerencial || '(sem categoria)'))).sort((a, b) => a.localeCompare(b))

  const despesasConta = contaFiltro
    ? despesasPeriodo.filter(i => (i.desc_conta_gerencial || '(sem categoria)') === contaFiltro)
    : despesasPeriodo

  // Fornecedores disponíveis pro seletor — reflete período + conta já filtrados
  // (escolher uma conta gerencial primeiro estreita a lista de fornecedores).
  const fornecedoresDisponiveis = Array.from(new Set(despesasConta.map(i => i.fantasia_cliente_fornecedor || '(sem fornecedor)'))).sort((a, b) => a.localeCompare(b))

  const despesas = fornecedorFiltro
    ? despesasConta.filter(i => (i.fantasia_cliente_fornecedor || '(sem fornecedor)') === fornecedorFiltro)
    : despesasConta

  const totalDespesas  = despesas.reduce((s, i) => s + (i.v_lancamento ?? 0), 0)
  const totalLiquidado = despesas.filter(i => i.situacao === 'LIQUIDADO').reduce((s, i) => s + (i.v_lancamento ?? 0), 0)
  const totalAberto    = despesas.filter(i => i.situacao === 'ATIVO').reduce((s, i) => s + (i.v_lancamento ?? 0), 0)

  const porGerencial: Record<string, number> = {}
  for (const i of despesas) { const g = i.desc_conta_gerencial || '(sem categoria)'; porGerencial[g] = (porGerencial[g] ?? 0) + (i.v_lancamento ?? 0) }
  const top10Ger = Object.entries(porGerencial).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, value]) => ({ name, value }))

  // Conta Gerencial → Fornecedor → Centro de Custo
  type FornData = { total: number; centros: Record<string, number> }
  type ContaData = { total: number; fornecedores: Record<string, FornData> }

  const porConta = useMemo(() => {
    const result: Record<string, ContaData> = {}
    for (const i of despesas) {
      const conta  = i.desc_conta_gerencial          || '(sem categoria)'
      const forn   = i.fantasia_cliente_fornecedor    || '(sem fornecedor)'
      const centro = i.desc_centro_custo              || '(sem projeto)'
      result[conta] ??= { total: 0, fornecedores: {} }
      result[conta].total += i.v_lancamento ?? 0
      result[conta].fornecedores[forn] ??= { total: 0, centros: {} }
      result[conta].fornecedores[forn].total += i.v_lancamento ?? 0
      result[conta].fornecedores[forn].centros[centro] = (result[conta].fornecedores[forn].centros[centro] ?? 0) + (i.v_lancamento ?? 0)
    }
    return result
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [despesas])

  const contasOrdenadas = Object.entries(porConta).sort((a, b) => b[1].total - a[1].total)

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 flex-wrap">
        <label className="text-xs text-text-muted">Período (competência):</label>
        <input
          type="date" value={dataDe} onChange={e => setDataDe(e.target.value)}
          className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-text-main focus:outline-none focus:border-primary/50"
        />
        <span className="text-text-muted text-xs">até</span>
        <input
          type="date" value={dataAte} onChange={e => setDataAte(e.target.value)}
          className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-text-main focus:outline-none focus:border-primary/50"
        />
        {(dataDe || dataAte) && (
          <button onClick={() => { setDataDe(''); setDataAte('') }} className="text-xs text-text-muted hover:text-text-main underline underline-offset-2">
            Limpar período
          </button>
        )}

        <label className="text-xs text-text-muted ml-2">Conta Gerencial:</label>
        <select
          value={contaFiltro}
          onChange={e => { setContaFiltro(e.target.value); setFornecedorFiltro('') }}
          className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-text-main focus:outline-none focus:border-primary/50 max-w-[240px]"
        >
          <option value="" className="bg-surface">Todas</option>
          {contasDisponiveis.map(c => (
            <option key={c} value={c} className="bg-surface">{c}</option>
          ))}
        </select>
        {contaFiltro && (
          <button onClick={() => { setContaFiltro(''); setFornecedorFiltro('') }} className="text-xs text-text-muted hover:text-text-main underline underline-offset-2">
            Limpar conta
          </button>
        )}

        <label className="text-xs text-text-muted ml-2">Fornecedor:</label>
        <select
          value={fornecedorFiltro}
          onChange={e => setFornecedorFiltro(e.target.value)}
          className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-text-main focus:outline-none focus:border-primary/50 max-w-[240px]"
        >
          <option value="" className="bg-surface">Todos</option>
          {fornecedoresDisponiveis.map(f => (
            <option key={f} value={f} className="bg-surface">{f}</option>
          ))}
        </select>
        {fornecedorFiltro && (
          <button onClick={() => setFornecedorFiltro('')} className="text-xs text-text-muted hover:text-text-main underline underline-offset-2">
            Limpar fornecedor
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KPICard title="Total Despesas"  value={fmtCompact(totalDespesas)}  color="#94a3b8" />
        <KPICard title="Total Liquidado" value={fmtCompact(totalLiquidado)} color={C_RECEITA} />
        <KPICard title="Total em Aberto" value={fmtCompact(totalAberto)}    color={C_CORAL} />
      </div>

      <div className="card">
        <h3 className="text-text-main text-sm font-semibold mb-4">Top 10 Contas Gerenciais</h3>
        {top10Ger.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={top10Ger} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" horizontal={false} />
              <XAxis type="number" tickFormatter={v => fmtCompact(v as number)} tick={{ fill: '#8892b0', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" tick={{ fill: '#8892b0', fontSize: 10 }} axisLine={false} tickLine={false} width={150} />
              <Tooltip content={<TTip />} />
              <Bar dataKey="value" name="Valor" fill={C_CORAL} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : <EmptyChart />}
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="px-5 py-3 border-b border-white/10 text-text-main text-sm font-semibold">Por Conta Gerencial → Fornecedor → Centro de Custo</div>
        {contasOrdenadas.length > 0 ? contasOrdenadas.map(([conta, { total: contaTotal, fornecedores }]) => {
          const fornSort = Object.entries(fornecedores).sort((a, b) => b[1].total - a[1].total)
          return (
            <div key={conta}>
              <button
                onClick={() => setExpandidosConta(p => ({ ...p, [conta]: !p[conta] }))}
                className="w-full flex items-center gap-2 px-5 py-3 text-left text-sm font-bold border-b border-white/10 hover:opacity-80 transition-opacity text-text-main"
                style={{ background: 'rgba(249,115,22,0.1)', borderLeft: `3px solid ${C_CORAL}` }}
              >
                {expandidosConta[conta] ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                <span className="flex-1 uppercase tracking-wider truncate">{conta}</span>
                <span>{fmtCompact(contaTotal)}</span>
              </button>
              {expandidosConta[conta] && fornSort.map(([forn, { total: fornTotal, centros }]) => {
                const fk = `${conta}::${forn}`
                return (
                  <div key={forn}>
                    <button
                      onClick={() => setExpandidosFornecedor(p => ({ ...p, [fk]: !p[fk] }))}
                      className="w-full flex items-center gap-2 px-5 py-2.5 pl-10 text-left text-xs text-text-muted hover:bg-white/5 transition-colors border-b border-white/5 bg-black/15"
                    >
                      {expandidosFornecedor[fk] ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                      <span className="flex-1 truncate">{forn}</span>
                      <span className="font-medium text-text-main">{fmtCompact(fornTotal)}</span>
                    </button>
                    {expandidosFornecedor[fk] && Object.entries(centros).sort((a, b) => b[1] - a[1]).map(([centro, cVal]) => (
                      <div key={centro} className="flex justify-between px-5 py-1.5 pl-16 text-xs text-text-muted border-b border-white/5 bg-black/20">
                        <span className="truncate flex-1 pr-3">{centro}</span>
                        <span className="shrink-0">{fmtCompact(cVal)}</span>
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>
          )
        }) : <div className="px-5 py-8 text-center text-text-muted text-sm">Nenhum dado disponível para o período/filtro selecionado</div>}
      </div>
    </div>
  )
}

// ─── Aba 4: Dados (tabela bruta boletim) ─────────────────────────
const PAGE_SIZE = 100

function TabelaDados({ boletim: boletimRaw, filtroProj }: { boletim: BoletimRecord[]; filtroProj: string }) {
  const fp = filtroProj.toLowerCase().trim()
  const boletim = fp ? boletimRaw.filter(r => (r.desc_centro_custo ?? '').toLowerCase().includes(fp)) : boletimRaw
  const [filtro, setFiltro] = useState('')
  const [pagina, setPagina] = useState(0)

  const filtradas = useMemo(() => {
    const f = filtro.toLowerCase().trim()
    if (!f) return boletim
    return boletim.filter(r =>
      (r.desc_centro_custo ?? '').toLowerCase().includes(f) ||
      (r.fantasia_cliente_fornecedor ?? '').toLowerCase().includes(f) ||
      (r.desc_conta_gerencial ?? '').toLowerCase().includes(f)
    )
  }, [boletim, filtro])

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / PAGE_SIZE))
  const paginaAtual  = Math.min(pagina, totalPaginas - 1)
  const inicio       = paginaAtual * PAGE_SIZE
  const pagina_dados = filtradas.slice(inicio, inicio + PAGE_SIZE)

  function trocarFiltro(v: string) { setFiltro(v); setPagina(0) }

  const totalFiltrado = filtradas.reduce((s, r) => s + (r.v_lancamento ?? 0), 0)

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            value={filtro}
            onChange={e => trocarFiltro(e.target.value)}
            placeholder="Filtrar por fantasia, c. custo ou gerencial…"
            className="w-full bg-white/5 border border-white/10 rounded-lg pl-8 pr-3 py-2 text-sm text-text-main placeholder:text-text-muted focus:outline-none focus:border-primary/50"
          />
        </div>
        <div className="text-xs text-text-muted shrink-0">
          <span className="text-text-main font-semibold">{filtradas.length.toLocaleString('pt-BR')}</span> linhas
          {filtro && <span className="ml-1">(filtrado)</span>}
          {' · '}
          <span className="text-text-main font-semibold">{fmtCompact(totalFiltrado)}</span>
          {' · '}pág. {paginaAtual + 1}/{totalPaginas}
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-white/10 bg-white/5">
                <th className="text-left px-3 py-2.5 text-text-muted font-semibold whitespace-nowrap">Tipo</th>
                <th className="text-left px-3 py-2.5 text-text-muted font-semibold whitespace-nowrap">Fantasia</th>
                <th className="text-left px-3 py-2.5 text-text-muted font-semibold whitespace-nowrap">C. Custo</th>
                <th className="text-left px-3 py-2.5 text-text-muted font-semibold whitespace-nowrap">C. Gerencial</th>
                <th className="text-left px-3 py-2.5 text-text-muted font-semibold whitespace-nowrap">Vencimento</th>
                <th className="text-left px-3 py-2.5 text-text-muted font-semibold whitespace-nowrap">Liquidação</th>
                <th className="text-left px-3 py-2.5 text-text-muted font-semibold whitespace-nowrap">Competência</th>
                <th className="text-right px-3 py-2.5 text-text-muted font-semibold whitespace-nowrap">V. Lançamento</th>
                <th className="text-left px-3 py-2.5 text-text-muted font-semibold whitespace-nowrap">Situação</th>
              </tr>
            </thead>
            <tbody>
              {pagina_dados.map((r, i) => (
                <tr key={r.id ?? i} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                  <td className="px-3 py-2">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      r.tipo === 'RECEITA'    ? 'bg-emerald-500/15 text-emerald-400' :
                      r.tipo === 'DESPESA'    ? 'bg-red-500/15 text-red-400' :
                                               'bg-purple-500/15 text-purple-400'
                    }`}>{r.tipo}</span>
                  </td>
                  <td className="px-3 py-2 text-text-main max-w-[160px] truncate" title={r.fantasia_cliente_fornecedor}>{r.fantasia_cliente_fornecedor || '—'}</td>
                  <td className="px-3 py-2 text-text-main max-w-[180px] truncate" title={r.desc_centro_custo}>{r.desc_centro_custo || '—'}</td>
                  <td className="px-3 py-2 text-text-muted max-w-[160px] truncate" title={r.desc_conta_gerencial}>{r.desc_conta_gerencial || '—'}</td>
                  <td className="px-3 py-2 text-text-muted whitespace-nowrap">{r.d_vencimento ?? '—'}</td>
                  <td className="px-3 py-2 text-text-muted whitespace-nowrap">{r.d_liquidacao ?? '—'}</td>
                  <td className="px-3 py-2 text-text-muted whitespace-nowrap">{r.d_competencia ?? '—'}</td>
                  <td className="px-3 py-2 text-right font-medium text-text-main whitespace-nowrap">{r.v_lancamento.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
                  <td className="px-3 py-2">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${r.situacao === 'LIQUIDADO' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'}`}>
                      {r.situacao}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {totalPaginas > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button
            onClick={() => setPagina(p => Math.max(0, p - 1))}
            disabled={paginaAtual === 0}
            className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-text-muted hover:text-text-main disabled:opacity-30 transition-colors"
          >
            <ChevronLeft size={14} />
          </button>
          {Array.from({ length: Math.min(7, totalPaginas) }, (_, i) => {
            const offset = Math.max(0, Math.min(paginaAtual - 3, totalPaginas - 7))
            const pg = i + offset
            return (
              <button
                key={pg}
                onClick={() => setPagina(pg)}
                className={`w-7 h-7 rounded-lg text-xs transition-colors ${
                  pg === paginaAtual
                    ? 'bg-primary text-white'
                    : 'bg-white/5 border border-white/10 text-text-muted hover:text-text-main'
                }`}
              >
                {pg + 1}
              </button>
            )
          })}
          <button
            onClick={() => setPagina(p => Math.min(totalPaginas - 1, p + 1))}
            disabled={paginaAtual >= totalPaginas - 1}
            className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-text-muted hover:text-text-main disabled:opacity-30 transition-colors"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  )
}

// ─── Empty state genérico ─────────────────────────────────────────
function EmptyChart({ label = 'Sem dados' }: { label?: string }) {
  return <div className="flex items-center justify-center h-40 text-text-muted text-sm">{label}</div>
}

// ─── Fornecedores (ranking real, direto do Everest via CAP) ───────
function FornecedoresPorCusto({ cap: capRaw, filtroProj }: { cap: CAPRecord[]; filtroProj: string }) {
  const [busca, setBusca] = useState('')
  const [expandidos, setExpandidos] = useState<Record<string, boolean>>({})
  const fp = filtroProj.toLowerCase().trim()

  const ranking = useMemo(() => {
    const map = new Map<string, { total: number; titulos: number; porCentro: Map<string, { total: number; titulos: number }> }>()
    for (const i of capRaw) {
      if (fp && !(i.desc_centro_custo ?? '').toLowerCase().includes(fp)) continue
      const nome = i.fantasia_fornecedor?.trim() || '(sem fornecedor)'
      const centro = i.desc_centro_custo?.trim() || '(sem centro de custo)'
      const prev = map.get(nome) ?? { total: 0, titulos: 0, porCentro: new Map() }
      prev.total += i.v_titulo ?? 0
      prev.titulos += 1
      const prevCentro = prev.porCentro.get(centro) ?? { total: 0, titulos: 0 }
      prev.porCentro.set(centro, { total: prevCentro.total + (i.v_titulo ?? 0), titulos: prevCentro.titulos + 1 })
      map.set(nome, prev)
    }
    return [...map.entries()]
      .map(([nome, v]) => ({
        nome, total: v.total, titulos: v.titulos,
        porCentro: [...v.porCentro.entries()].map(([centro, c]) => ({ centro, ...c })).sort((a, b) => b.total - a.total),
      }))
      .sort((a, b) => b.total - a.total)
  }, [capRaw, fp])

  const filtrado = useMemo(() => {
    const b = busca.toLowerCase().trim()
    if (!b) return ranking
    return ranking.filter(f => f.nome.toLowerCase().includes(b))
  }, [ranking, busca])

  const maxTotal = filtrado[0]?.total || 1

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4 gap-4 flex-wrap">
        <h3 className="text-sm font-semibold text-text-main">Fornecedores por Custo <span className="text-xs text-text-muted font-normal">Valor real pago — Everest (CAP)</span></h3>
        <div className="relative w-full sm:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            value={busca}
            onChange={e => setBusca(e.target.value)}
            placeholder="Buscar fornecedor..."
            className="w-full bg-white/5 border border-white/10 rounded-lg pl-9 pr-3 py-2 text-sm text-text-main placeholder:text-text-muted focus:outline-none focus:border-primary/40"
          />
        </div>
      </div>
      {filtrado.length === 0 ? (
        <EmptyChart label="Nenhum fornecedor encontrado" />
      ) : (
        <div className="space-y-2.5 max-h-[640px] overflow-y-auto pr-1">
          {filtrado.map((f, i) => {
            const aberto = !!expandidos[f.nome]
            const maxCentro = f.porCentro[0]?.total || 1
            return (
              <div key={f.nome}>
                <button
                  type="button"
                  onClick={() => setExpandidos(prev => ({ ...prev, [f.nome]: !prev[f.nome] }))}
                  className="w-full text-left"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[10px] text-text-muted w-6 text-right shrink-0">{i + 1}</span>
                    {aberto ? <ChevronDown size={12} className="text-text-muted shrink-0" /> : <ChevronRight size={12} className="text-text-muted shrink-0" />}
                    <span className="text-xs text-text-main truncate flex-1" title={f.nome}>{f.nome}</span>
                    <span className="text-[10px] text-text-muted shrink-0">{f.titulos} título{f.titulos !== 1 ? 's' : ''}</span>
                    <span className="text-xs font-semibold text-text-main shrink-0 w-28 text-right">{fmtCompact(f.total)}</span>
                  </div>
                  <div className="ml-8 h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.05)' }}>
                    <div className="h-full rounded-full" style={{ width: `${(f.total / maxTotal) * 100}%`, background: 'rgba(0,184,148,0.7)' }} />
                  </div>
                </button>
                {aberto && (
                  <div className="ml-8 mt-2 mb-1 space-y-1.5 border-l border-white/10 pl-3">
                    {f.porCentro.map(c => (
                      <div key={c.centro}>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-text-muted truncate flex-1" title={c.centro}>{c.centro}</span>
                          <span className="text-[10px] text-text-muted shrink-0">{c.titulos} título{c.titulos !== 1 ? 's' : ''}</span>
                          <span className="text-[11px] text-text-main shrink-0 w-24 text-right">{fmtCompact(c.total)}</span>
                        </div>
                        <div className="h-1 rounded-full overflow-hidden mt-0.5" style={{ background: 'rgba(255,255,255,0.04)' }}>
                          <div className="h-full rounded-full" style={{ width: `${(c.total / maxCentro) * 100}%`, background: 'rgba(0,184,148,0.4)' }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── Página principal ─────────────────────────────────────────────
export function Financeiro() {
  const { boletim, cap, dimensaoProjetos, uploadMeta, carregando, uploadBoletim, uploadCAP } = useFinanceiro()
  const { isAdmin } = useAuth()
  const [abaAtiva, setAbaAtiva] = useState<AbaId>('resultado')
  const [filtroProj, setFiltroProj] = useState('')
  const [processando, setProcessando] = useState({ BOLETIM: false, CAP: false })
  const [toast, setToast] = useState<{ mensagem: string; tipo: 'sucesso' | 'erro' } | null>(null)
  const boletimRef  = useRef<HTMLInputElement>(null)
  const capRef      = useRef<HTMLInputElement>(null)
  const conteudoRef = useRef<HTMLDivElement>(null)

  const semDados = boletim.length === 0

  async function handleExportarPDF() {
    if (abaAtiva === 'fornecedores' || abaAtiva === 'contaGerencial') return // abas sem relatório em PDF por enquanto
    const graficos = conteudoRef.current ? await capturarGraficos(conteudoRef.current) : []
    gerarRelatorioFinanceiro(abaAtiva, boletim, cap, dimensaoProjetos, filtroProj, graficos)
  }

  // Relatório de apresentação do projeto filtrado (PDF novo; o Exportar PDF antigo continua igual)
  async function handleRelatorioProjeto() {
    const f = filtroProj.trim().toLowerCase()
    if (!f) { setToast({ mensagem: 'Digite o projeto no filtro (ex.: unifenas 42) para gerar o relatório.', tipo: 'erro' }); return }
    const achou = boletim.some(r => (r.desc_centro_custo ?? '').toLowerCase().includes(f)) || cap.some(r => (r.desc_centro_custo ?? '').toLowerCase().includes(f))
    if (!achou) { setToast({ mensagem: `Nenhum lançamento encontrado para "${filtroProj.trim()}".`, tipo: 'erro' }); return }
    try {
      const logo = await carregarLogoParaPdf(logoAlliance) // sem logo, o relatório sai igual
      gerarRelatorioProjeto(boletim, cap, filtroProj, { logo, atualizadoEm: uploadMeta.BOLETIM ? tempoDesde(uploadMeta.BOLETIM.uploaded_at) : undefined })
      setToast({ mensagem: 'Relatório do projeto gerado.', tipo: 'sucesso' })
    } catch (e: any) {
      setToast({ mensagem: `Erro ao gerar o relatório: ${e?.message ?? e}`, tipo: 'erro' })
    }
  }

  async function handleBoletim(arquivo: File | undefined) {
    if (!arquivo) return
    if (!arquivo.name.toLowerCase().endsWith('.xlsx')) { setToast({ mensagem: 'Envie um arquivo .xlsx válido.', tipo: 'erro' }); return }
    setProcessando(p => ({ ...p, BOLETIM: true }))
    try {
      const { totalLinhas } = await uploadBoletim(arquivo)
      setToast({ mensagem: `Boletim atualizado — ${totalLinhas.toLocaleString('pt-BR')} registros importados.`, tipo: 'sucesso' })
    } catch (err: unknown) {
      const e = err as { message?: string; tipo?: string }
      setToast({ mensagem: e.tipo === 'ABA_NAO_ENCONTRADA' ? (e.message ?? 'Erro') : `Erro ao processar Boletim: ${e.message}`, tipo: 'erro' })
    } finally {
      setProcessando(p => ({ ...p, BOLETIM: false }))
      if (boletimRef.current) boletimRef.current.value = ''
    }
  }

  async function handleCAP(arquivo: File | undefined) {
    if (!arquivo) return
    if (!arquivo.name.toLowerCase().endsWith('.xlsx')) { setToast({ mensagem: 'Envie um arquivo .xlsx válido.', tipo: 'erro' }); return }
    setProcessando(p => ({ ...p, CAP: true }))
    try {
      const { totalLinhas } = await uploadCAP(arquivo)
      setToast({ mensagem: `CAP atualizado — ${totalLinhas.toLocaleString('pt-BR')} títulos ATIVO importados.`, tipo: 'sucesso' })
    } catch (err: unknown) {
      const e = err as { message?: string; tipo?: string }
      setToast({ mensagem: e.tipo === 'ABA_NAO_ENCONTRADA' ? (e.message ?? 'Erro') : `Erro ao processar CAP: ${e.message}`, tipo: 'erro' })
    } finally {
      setProcessando(p => ({ ...p, CAP: false }))
      if (capRef.current) capRef.current.value = ''
    }
  }

  return (
    <div className="p-6 max-w-screen-xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="text-text-main text-xl font-bold">Financeiro</h1>
          <p className="text-text-muted text-xs mt-0.5">Boletim Financeiro Consolidado</p>
        </div>

        <div className="flex gap-3 flex-wrap items-start">
          <button
            onClick={handleExportarPDF}
            disabled={semDados || abaAtiva === 'fornecedores' || abaAtiva === 'contaGerencial'}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-40 bg-white/5 border border-white/10 text-text-muted hover:text-text-main hover:bg-white/10"
          >
            <FileDown size={14} />
            Exportar PDF
          </button>
          <button
            onClick={handleRelatorioProjeto}
            disabled={semDados || !filtroProj.trim()}
            title={filtroProj.trim() ? 'Relatório de apresentação do projeto filtrado' : 'Digite o projeto no filtro para gerar o relatório'}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-40 bg-primary/10 border border-primary/20 text-primary hover:bg-primary/20"
          >
            <FileText size={14} />
            Relatório do projeto
          </button>
        </div>

        {isAdmin && (
          <div className="flex gap-3 flex-wrap items-start">
            {/* Boletim */}
            <div className="flex flex-col items-end gap-1">
              <input ref={boletimRef} type="file" accept=".xlsx" className="hidden"
                onChange={e => handleBoletim(e.target.files?.[0])} />
              <button
                onClick={() => boletimRef.current?.click()}
                disabled={processando.BOLETIM}
                className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 bg-primary/10 border border-primary/20 text-primary hover:bg-primary/20"
              >
                {processando.BOLETIM ? <Loader size={14} className="animate-spin" /> : <Upload size={14} />}
                Atualizar Boletim
              </button>
              {uploadMeta.BOLETIM && (
                <span className="text-xs text-text-muted">
                  {tempoDesde(uploadMeta.BOLETIM.uploaded_at)} · {(uploadMeta.BOLETIM.total_linhas ?? 0).toLocaleString('pt-BR')} linhas
                </span>
              )}
            </div>
            {/* CAP */}
            <div className="flex flex-col items-end gap-1">
              <input ref={capRef} type="file" accept=".xlsx" className="hidden"
                onChange={e => handleCAP(e.target.files?.[0])} />
              <button
                onClick={() => capRef.current?.click()}
                disabled={processando.CAP}
                className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 bg-white/5 border border-white/10 text-text-muted hover:text-text-main hover:bg-white/10"
              >
                {processando.CAP ? <Loader size={14} className="animate-spin" /> : <Upload size={14} />}
                Atualizar CAP
              </button>
              {uploadMeta.CAP && (
                <span className="text-xs text-text-muted">
                  {tempoDesde(uploadMeta.CAP.uploaded_at)} · {(uploadMeta.CAP.total_linhas ?? 0).toLocaleString('pt-BR')} linhas
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Sub-abas + filtro de projeto */}
      <div className="flex items-end justify-between border-b border-white/10 mb-5 gap-4 flex-wrap">
        <div className="flex gap-1">
          {ABAS.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => setAbaAtiva(id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px ${
                abaAtiva === id
                  ? 'text-primary border-primary'
                  : 'text-text-muted border-transparent hover:text-text-main'
              }`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
        <div className="relative mb-1 shrink-0">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            value={filtroProj}
            onChange={e => setFiltroProj(e.target.value)}
            placeholder="Filtrar por projeto…"
            className="w-56 bg-white/5 border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-text-main placeholder:text-text-muted focus:outline-none focus:border-primary/50"
          />
        </div>
      </div>

      {/* Conteúdo */}
      {carregando ? (
        <div className="flex items-center justify-center h-64 gap-3 text-text-muted">
          <Loader size={20} className="animate-spin" />
          <span className="text-sm">Carregando dados financeiros...</span>
        </div>
      ) : semDados ? (
        <div className="card flex flex-col items-center justify-center py-16 gap-3 text-center">
          <div className="rounded-inner p-3 bg-white/5">
            <Upload size={24} className="text-text-muted" />
          </div>
          <p className="text-text-muted font-medium">Nenhum dado financeiro carregado</p>
          <p className="text-text-muted text-xs max-w-sm leading-relaxed">
            Use o botão <strong className="text-primary">Atualizar Boletim</strong> para importar o Boletim Financeiro Consolidado.
          </p>
        </div>
      ) : (
        <div ref={conteudoRef}>
          {abaAtiva === 'resultado' && <ResultadoProjetos boletim={boletim} cap={cap} dimensaoProjetos={dimensaoProjetos} filtroProj={filtroProj} />}
          {abaAtiva === 'fluxo'    && <FluxoCaixa cap={cap} filtroProj={filtroProj} />}
          {abaAtiva === 'despesas'     && <ControleDespesas boletim={boletim} cap={cap} dimensaoProjetos={dimensaoProjetos} filtroProj={filtroProj} />}
          {abaAtiva === 'contaGerencial' && <ContaGerencial boletim={boletim} cap={cap} filtroProj={filtroProj} />}
          {abaAtiva === 'fornecedores' && <FornecedoresPorCusto cap={cap} filtroProj={filtroProj} />}
          {abaAtiva === 'dados'        && <TabelaDados boletim={boletim} filtroProj={filtroProj} />}
        </div>
      )}

      {toast && <Toast mensagem={toast.mensagem} tipo={toast.tipo} onFechar={() => setToast(null)} />}
    </div>
  )
}
