import { useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from 'recharts'
import { format, subDays, subMonths } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { AlertTriangle, CheckCircle2, TrendingUp, Zap, Target } from 'lucide-react'
import { useFinanceData } from '../hooks/useFinanceData'
import { useUI } from '../contexts/UIContext'
import { formatBRL, isInMonth, summarize } from '../lib/finance'
import { usePeople } from '../hooks/usePeople'
import { Amount, Card, EyeToggle, IconTile, MonthSwitcher, Page, SectionTitle, Segmented, TopBar } from '../components/ui'
import { cx } from '../components/ui/styles'

const tooltipStyle = {
  background: 'var(--c-surface)',
  border: '1px solid var(--c-border)',
  borderRadius: 14,
  color: 'var(--c-text)',
  fontSize: 13,
  boxShadow: '0 8px 24px rgb(0 0 0 / 0.12)',
}

export default function Analytics() {
  const { transactions: allTransactions, categories } = useFinanceData()
  // Quem gastou: Nosso (tudo) / Meu / da outra pessoa
  const { people, ownerOf, defaultScope } = usePeople()
  const [picked, setScope] = useState<string | null>(null)
  const scope = picked ?? defaultScope ?? 'all'
  const transactions = useMemo(
    () => (scope === 'all' ? allTransactions : allTransactions.filter(t => ownerOf(t) === scope)),
    [allTransactions, scope, ownerOf]
  )
  const { month, setMonth, showValues } = useUI()
  const [distType, setDistType] = useState<'expense' | 'investment'>('expense')
  const money = (v: unknown) => (showValues ? formatBRL(Number(v) || 0) : 'R$ •••')

  const data = useMemo(() => {
    const cur = transactions.filter(t => isInMonth(t.date, month))
    const prev = transactions.filter(t => isInMonth(t.date, subMonths(month, 1)))
    const m = summarize(cur)
    const p = summarize(prev)
    const all = summarize(transactions)

    const savingRate = m.income > 0 ? ((m.income - m.expense) / m.income) * 100 : 0
    const investmentRate = m.income > 0 ? (m.investment / m.income) * 100 : 0
    const expenseVariation = p.expense > 0 ? ((m.expense - p.expense) / p.expense) * 100 : null

    const months = Array.from({ length: 6 }).map((_, i) => {
      const d = subMonths(month, 5 - i)
      const s = summarize(transactions.filter(t => isInMonth(t.date, d)))
      return { name: format(d, 'MMM', { locale: ptBR }).replace('.', ''), income: s.income, expense: s.expense, investment: s.investment }
    })

    // Distribuição por categoria (barras horizontais, maiores primeiro; o resto vira "Outras")
    const dist = categories
      .filter(c => c.type === distType)
      .map(c => ({
        name: c.name,
        icon: c.icon,
        value: cur
          .filter(t => t.type === distType && (t.category_id === c.id || (!t.category_id && t.category === c.name)))
          .reduce((s, t) => s + (Number(t.amount) || 0), 0),
      }))
      .filter(c => c.value > 0)
      .sort((a, b) => b.value - a.value)
    const top = dist.slice(0, 7)
    const rest = dist.slice(7).reduce((s, c) => s + c.value, 0)
    if (rest > 0) top.push({ name: 'Outras', icon: '…', value: rest })
    const distTotal = dist.reduce((s, c) => s + c.value, 0)

    const days = Array.from({ length: 15 }).map((_, i) => {
      const d = subDays(new Date(), 14 - i)
      const key = format(d, 'yyyy-MM-dd')
      return {
        day: format(d, 'dd/MM'),
        amount: transactions.filter(t => t.date.slice(0, 10) === key && t.type === 'expense').reduce((s, t) => s + (Number(t.amount) || 0), 0),
      }
    })

    return { m, all, savingRate, investmentRate, expenseVariation, months, dist: top, distTotal, days }
  }, [transactions, categories, month, distType])

  const insight = useMemo(() => {
    const { m, savingRate, investmentRate, expenseVariation } = data
    if (m.income === 0 && (m.expense > 0 || m.investment > 0))
      return { tone: 'expense' as const, icon: AlertTriangle, text: 'Ainda não há receitas lançadas neste mês, mas já houve saídas.' }
    if (m.balance < 0)
      return { tone: 'expense' as const, icon: AlertTriangle, text: 'As saídas passaram das entradas neste mês.' }
    if (expenseVariation !== null && expenseVariation > 25)
      return { tone: 'warn' as const, icon: Zap, text: `Os gastos subiram ${expenseVariation.toFixed(0)}% em relação ao mês anterior.` }
    if (investmentRate > 15)
      return { tone: 'income' as const, icon: Target, text: `Vocês investiram ${investmentRate.toFixed(0)}% do que entrou. Ótima consistência.` }
    if (savingRate > 30 && investmentRate < 5)
      return { tone: 'primary' as const, icon: Zap, text: 'Sobrou uma boa margem e quase nada foi investido. Que tal aplicar parte dela?' }
    if (expenseVariation !== null && expenseVariation < -15 && m.expense > 0)
      return { tone: 'income' as const, icon: CheckCircle2, text: `Os gastos caíram ${Math.abs(expenseVariation).toFixed(0)}% em relação ao mês anterior.` }
    if (savingRate > 15)
      return { tone: 'income' as const, icon: TrendingUp, text: 'Boa saúde financeira: sobrou uma fatia saudável do que entrou.' }
    return { tone: 'neutral' as const, icon: TrendingUp, text: 'Mês em andamento. Continue lançando para uma análise mais completa.' }
  }, [data])

  const maxDist = data.dist[0]?.value || 1

  return (
    <>
      <TopBar
        title="Relatórios"
        right={
          <>
            <MonthSwitcher value={month} onChange={setMonth} />
            <EyeToggle />
          </>
        }
      />
      <Page>
        {people.length > 1 && (
          <Segmented
            value={scope}
            onChange={setScope}
            className="mb-3 md:max-w-sm"
            options={[{ value: 'all', label: 'Nosso' }, ...people.map(p => ({ value: p.userId, label: p.isMe ? 'Meu' : p.name }))]}
          />
        )}
        <div className="md:grid md:grid-cols-2 md:gap-6 md:items-start">
          <div>
            {/* Acumulado desde o início */}
            <div className="rounded-3xl bg-hero border border-hero-line p-5 mb-4 text-white">
              <p className="text-sm text-hero-muted">Saldo acumulado (desde o início)</p>
              <Amount
                value={data.all.balance}
                sign={data.all.balance < 0 ? '-' : null}
                className="block text-2xl font-semibold mt-1"
                hidden="R$ ••••••"
              />
              <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-white/10">
                <div className="min-w-0">
                  <p className="text-xs text-hero-muted">Total investido</p>
                  <Amount value={data.all.investment} className="block text-sm font-semibold text-hero-income truncate" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-hero-muted">Entradas − gastos</p>
                  <Amount
                    value={data.all.income - data.all.expense}
                    sign={data.all.income - data.all.expense < 0 ? '-' : null}
                    className="block text-sm font-semibold truncate"
                  />
                </div>
              </div>
            </div>

            {/* Indicadores do mês */}
            <div className="grid grid-cols-3 gap-2 mb-4">
              <Kpi label="Sobrou" value={`${data.savingRate.toFixed(0)}%`} hint="das entradas" />
              <Kpi label="Investido" value={`${data.investmentRate.toFixed(0)}%`} hint="das entradas" />
              <Kpi
                label="Gastos"
                value={data.expenseVariation === null ? '—' : `${data.expenseVariation > 0 ? '+' : ''}${data.expenseVariation.toFixed(0)}%`}
                hint="vs mês anterior"
                className={data.expenseVariation !== null && data.expenseVariation > 0 ? 'text-expense' : 'text-income'}
              />
            </div>

            <Card className="p-4 mb-5 flex items-start gap-3">
              <IconTile tone={insight.tone}>
                <insight.icon size={18} />
              </IconTile>
              <p className="text-base text-ink leading-snug pt-1.5">{insight.text}</p>
            </Card>

            {/* Distribuição por categoria */}
            <section className="mb-5">
              <SectionTitle>Por categoria</SectionTitle>
              <Card className="p-4">
                <Segmented
                  value={distType}
                  onChange={setDistType}
                  className="mb-3"
                  options={[
                    { value: 'expense', label: 'Gastos' },
                    { value: 'investment', label: 'Investimentos' },
                  ]}
                />
                {data.dist.length === 0 && <p className="text-sm text-muted text-center py-6">Nada neste mês.</p>}
                <div className="space-y-3">
                  {data.dist.map(c => (
                    <div key={c.name}>
                      <div className="flex items-baseline justify-between gap-2 mb-1">
                        <span className="text-sm text-ink truncate">
                          {c.icon} {c.name}
                        </span>
                        <span className="text-sm text-muted whitespace-nowrap">
                          <Amount value={c.value} className="text-ink font-medium" />
                          <span className="ml-1.5 num">{data.distTotal ? Math.round((c.value / data.distTotal) * 100) : 0}%</span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${(c.value / maxDist) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </section>
          </div>

          <div>
            {/* Fluxo de 6 meses */}
            <section className="mb-5">
              <SectionTitle>Últimos 6 meses</SectionTitle>
              <Card className="p-4">
                <div className="flex gap-4 mb-2">
                  <Legend color="var(--c-income)" label="Entradas" />
                  <Legend color="var(--c-expense)" label="Gastos" />
                  <Legend color="var(--c-primary)" label="Investido" />
                </div>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.months} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} barGap={2}>
                      <CartesianGrid vertical={false} stroke="var(--c-border)" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'var(--c-muted)' }} />
                      <YAxis hide />
                      <Tooltip cursor={{ fill: 'var(--c-surface-2)' }} formatter={money} contentStyle={tooltipStyle} labelStyle={{ textTransform: 'capitalize' }} />
                      <Bar dataKey="income" name="Entradas" fill="var(--c-income)" radius={[4, 4, 0, 0]} maxBarSize={12} />
                      <Bar dataKey="expense" name="Gastos" fill="var(--c-expense)" radius={[4, 4, 0, 0]} maxBarSize={12} />
                      <Bar dataKey="investment" name="Investido" fill="var(--c-primary)" radius={[4, 4, 0, 0]} maxBarSize={12} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </section>

            {/* Gastos diários */}
            <section className="mb-5">
              <SectionTitle>Gastos nos últimos 15 dias</SectionTitle>
              <Card className="p-4">
                <div className="h-36">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.days} margin={{ top: 8, right: 16, left: 16, bottom: 0 }}>
                      <defs>
                        <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--c-primary)" stopOpacity={0.25} />
                          <stop offset="100%" stopColor="var(--c-primary)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="day" axisLine={false} tickLine={false} interval={6} tick={{ fontSize: 11, fill: 'var(--c-muted)' }} />
                      <Tooltip formatter={money} contentStyle={tooltipStyle} cursor={{ stroke: 'var(--c-border)' }} />
                      <Area type="monotone" dataKey="amount" name="Gastos" stroke="var(--c-primary)" strokeWidth={2} fill="url(#areaFill)" activeDot={{ r: 4 }} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </section>
          </div>
        </div>
      </Page>
    </>
  )
}

function Kpi({ label, value, hint, className }: { label: string; value: string; hint: string; className?: string }) {
  return (
    <Card className="p-3 min-w-0">
      <p className="text-xs text-muted">{label}</p>
      <p className={cx('text-lg font-semibold num text-ink', className)}>{value}</p>
      <p className="text-xs text-muted truncate">{hint}</p>
    </Card>
  )
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted">
      <span className="w-2 h-2 rounded-full" style={{ background: color }} />
      {label}
    </span>
  )
}
