import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { format, getDate, isSameMonth } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { CalendarCheck, Receipt } from 'lucide-react'
import { useFinanceData } from '../hooks/useFinanceData'
import { useUI } from '../contexts/UIContext'
import { usePeople } from '../hooks/usePeople'
import { LastEntryCard } from '../components/LastEntryCard'
import { AlertsCard } from '../components/AlertsCard'
import { TransactionRow } from '../components/TransactionRow'
import { AddTransaction } from '../components/AddTransaction'
import { CategorySheet } from '../components/CategorySheet'
import { isInMonth, summarize } from '../lib/finance'
import { Amount, Card, EmptyState, EyeToggle, MonthSwitcher, Page, ProgressBar, SectionLink, SectionTitle, Segmented, TopBar } from '../components/ui'
import { cx } from '../components/ui/styles'
import type { Category, Transaction } from '../types/finance'

export default function Dashboard() {
  const { transactions, categories, recurringItems, isRecurringPaid } = useFinanceData()
  const { month, setMonth } = useUI()
  const { people, ownerOf, defaultScope } = usePeople()
  const navigate = useNavigate()
  const [picked, setScope] = useState<string | null>(null)
  const scope = picked ?? defaultScope ?? 'all'
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [openCategory, setOpenCategory] = useState<Category | null>(null)

  // Visão: Nosso (tudo) / Meu / da outra pessoa
  const scoped = useMemo(
    () => (scope === 'all' ? transactions : transactions.filter(t => ownerOf(t) === scope)),
    [transactions, scope, ownerOf]
  )
  const monthTx = useMemo(() => scoped.filter(t => isInMonth(t.date, month)), [scoped, month])
  const totals = useMemo(() => summarize(monthTx), [monthTx])

  const budget = useMemo(() => {
    return categories
      .filter(c => c.type === 'expense' && !c.is_archived)
      .map(c => ({
        cat: c,
        spent: monthTx
          .filter(t => t.type === 'expense' && (t.category_id === c.id || (!t.category_id && t.category === c.name)))
          .reduce((s, t) => s + (Number(t.amount) || 0), 0),
      }))
      .filter(x => x.spent > 0 || x.cat.budget_limit > 0)
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 5)
  }, [categories, monthTx])

  const upcoming = useMemo(() => {
    const today = isSameMonth(month, new Date()) ? getDate(new Date()) : 0
    return recurringItems
      .filter(r => r.is_active)
      .map(r => ({ r, paid: isRecurringPaid(r, month) }))
      .sort((a, b) => Number(a.paid) - Number(b.paid) || a.r.day - b.r.day)
      .map(x => ({ ...x, late: !x.paid && today > 0 && x.r.day < today }))
  }, [recurringItems, isRecurringPaid, month])
  const pendingTotal = upcoming.filter(u => !u.paid).reduce((s, u) => s + Number(u.r.amount), 0)

  // Os últimos cadastrados (pela hora do cadastro), não os de data mais adiante no mês:
  // assinaturas e parcelas futuras não podem esconder o que acabou de ser lançado
  const recent = useMemo(
    () =>
      [...monthTx]
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '') || b.date.localeCompare(a.date))
        .slice(0, 6),
    [monthTx]
  )

  const scopeOptions = [
    { value: 'all', label: 'Nosso' },
    ...people.map(p => ({ value: p.userId, label: p.isMe ? 'Meu' : p.name })),
  ]

  return (
    <>
      <TopBar
        title="Início"
        right={
          <>
            <MonthSwitcher value={month} onChange={setMonth} />
            <EyeToggle />
          </>
        }
      />
      <Page>
        {people.length > 1 && (
          <Segmented value={scope} onChange={setScope} options={scopeOptions} className="mb-3 md:max-w-sm" />
        )}

        <div className="md:grid md:grid-cols-2 md:gap-6 md:items-start">
          <div>
            {isSameMonth(month, new Date()) && <AlertsCard scope={scope} />}

            {/* Saldo do mês */}
            <div className="rounded-3xl bg-hero border border-hero-line p-5 mb-5 text-white anim-pop">
              <p className="text-sm text-hero-muted">
                Saldo de {format(month, 'MMMM', { locale: ptBR })}
              </p>
              <Amount
                value={totals.balance}
                sign={totals.balance < 0 ? '-' : null}
                className="block text-3xl font-semibold mt-1 tracking-tight"
                hidden="R$ ••••••"
              />
              <div className="grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-white/10">
                <HeroStat label="Receitas" value={totals.income} className="text-hero-income" />
                <HeroStat label="Gastos" value={totals.expense} className="text-hero-expense" />
                <HeroStat label="Investido" value={totals.investment} className="text-hero-muted" />
              </div>
            </div>

            <LastEntryCard transactions={transactions} />

            {/* Recorrentes do mês */}
            <section className="mb-5">
              <SectionTitle action={<SectionLink to="/recorrentes">Ver todos</SectionLink>}>
                Vencimentos do mês
              </SectionTitle>
              {upcoming.length === 0 ? (
                <Card>
                  <EmptyState icon={<CalendarCheck size={22} />} title="Nenhuma conta recorrente" text="Cadastre contas fixas e assinaturas em Recorrentes." />
                </Card>
              ) : (
                <>
                  <div className="flex gap-2.5 overflow-x-auto scrollbar-hide -mx-4 px-4 md:mx-0 md:px-0 pb-1">
                    {upcoming.slice(0, 8).map(({ r, paid, late }) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => navigate('/recorrentes')}
                        className={cx(
                          'shrink-0 w-[132px] rounded-2xl border p-3 text-left active:scale-95 transition',
                          paid ? 'bg-surface border-line opacity-60' : late ? 'bg-warn-soft border-warn-line' : 'bg-surface border-line'
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-lg leading-none">{r.icon || (r.kind === 'subscription' ? '🔁' : '🧾')}</span>
                          <span className={cx('text-xs font-semibold', paid ? 'text-income' : late ? 'text-warn' : 'text-muted')}>
                            {paid ? 'Pago' : late ? 'Atrasado' : `Dia ${r.day}`}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-ink truncate mt-2">{r.name}</p>
                        <Amount value={Number(r.amount)} className="text-sm font-semibold text-ink" />
                      </button>
                    ))}
                  </div>
                  {pendingTotal > 0 && (
                    <p className="text-xs text-muted mt-2 ml-1">
                      Falta pagar <Amount value={pendingTotal} className="font-semibold text-ink" /> este mês
                    </p>
                  )}
                </>
              )}
            </section>
          </div>

          <div>
            {/* Orçamento resumido */}
            <section className="mb-5">
              <SectionTitle action={<SectionLink to="/categorias">Orçamento</SectionLink>}>Gastos por categoria</SectionTitle>
              <Card className="px-4 py-1.5">
                {budget.length === 0 && <p className="text-sm text-muted py-4 text-center">Nenhum gasto neste mês.</p>}
                {budget.map(({ cat, spent }) => {
                  const over = cat.budget_limit > 0 && spent > cat.budget_limit
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setOpenCategory(cat)}
                      className="w-full py-2.5 text-left active:opacity-60"
                    >
                      <div className="flex items-center gap-2 mb-1.5">
                        <span className="text-base leading-none">{cat.icon || '📁'}</span>
                        <span className="text-sm font-medium text-ink flex-1 truncate">{cat.name}</span>
                        <span className="text-sm text-muted num">
                          <Amount value={spent} className={cx('font-semibold', over ? 'text-expense' : 'text-ink')} />
                          {cat.budget_limit > 0 && (
                            <>
                              {' / '}
                              <Amount value={cat.budget_limit} hidden="•••" />
                            </>
                          )}
                        </span>
                      </div>
                      <ProgressBar value={spent} max={cat.budget_limit || spent} danger={over} />
                    </button>
                  )
                })}
              </Card>
            </section>

            {/* Últimos lançamentos */}
            <section className="mb-5">
              <SectionTitle action={<SectionLink to="/transacoes">Extrato</SectionLink>}>Últimos lançamentos</SectionTitle>
              <Card className="px-4 py-1 divide-y divide-line">
                {recent.length === 0 ? (
                  <EmptyState icon={<Receipt size={22} />} title="Nada lançado neste mês" text="Toque em + para adicionar." />
                ) : (
                  recent.map(t => (
                    <TransactionRow
                      key={t.id}
                      t={t}
                      showPerson={scope === 'all'}
                      extra={format(new Date(t.date + 'T12:00:00'), 'dd/MM')}
                      onClick={() => setEditing(t)}
                    />
                  ))
                )}
              </Card>
            </section>
          </div>
        </div>
      </Page>

      <CategorySheet category={openCategory} transactions={monthTx} month={month} onClose={() => setOpenCategory(null)} onEdit={setEditing} />
      {editing && <AddTransaction editingTransaction={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function HeroStat({ label, value, className }: { label: string; value: number; className: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-hero-muted">{label}</p>
      <Amount value={value} className={cx('block text-sm font-semibold truncate', className)} />
    </div>
  )
}
