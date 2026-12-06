import { useMemo, useState } from 'react'
import { Plus, Pencil, Archive, ArchiveRestore, Trash2, ChevronDown, PieChart, Wand2 } from 'lucide-react'
import { RulesSheet } from '../components/RulesSheet'
import { useFinanceData } from '../hooks/useFinanceData'
import { useUI } from '../contexts/UIContext'
import { useToast } from '../contexts/ToastContext'
import { CategorySheet } from '../components/CategorySheet'
import { AddTransaction } from '../components/AddTransaction'
import { isInMonth, parseAmount } from '../lib/finance'
import { usePeople } from '../hooks/usePeople'
import { Amount, Button, Card, ConfirmSheet, EmptyState, EyeToggle, Field, MonthSwitcher, Page, ProgressBar, Segmented, Sheet, TopBar } from '../components/ui'
import { cx, inputClass } from '../components/ui/styles'
import type { Category, Transaction, TransactionType } from '../types/finance'

const EMOJIS = ['🛒', '🍔', '🏠', '🚗', '⛽', '💊', '🎓', '👕', '🎮', '✈️', '🐶', '💡', '📱', '🎁', '💇', '🍺', '💰', '💼', '📈', '🏦', '💎', '🧾', '🔧', '❤️']

const LABELS: Record<TransactionType, { tab: string; one: string; limit: string }> = {
  expense: { tab: 'Gastos', one: 'categoria de gasto', limit: 'Limite mensal' },
  income: { tab: 'Receitas', one: 'fonte de receita', limit: 'Valor previsto no mês' },
  investment: { tab: 'Investir', one: 'tipo de investimento', limit: 'Meta mensal' },
}

const matches = (t: Transaction, c: Category) => t.category_id === c.id || (!t.category_id && t.category === c.name)

export function Categories() {
  const { categories, transactions: allTransactions, upsertCategory, deleteCategory } = useFinanceData()
  // Quem gastou: Nosso (tudo) / Meu / da outra pessoa
  const { people, ownerOf, defaultScope } = usePeople()
  const [picked, setScope] = useState<string | null>(null)
  const scope = picked ?? defaultScope ?? 'all'
  const transactions = useMemo(
    () => (scope === 'all' ? allTransactions : allTransactions.filter(t => ownerOf(t) === scope)),
    [allTransactions, scope, ownerOf]
  )
  // O limite é do casal: na visão de uma pessoa mostra só quanto ela gastou
  const limitOf = (c: Category) => (scope === 'all' ? Number(c.budget_limit) || 0 : 0)
  const { month, setMonth } = useUI()
  const { showToast } = useToast()
  const [type, setType] = useState<TransactionType>('expense')
  const [form, setForm] = useState<Partial<Category> | null>(null)
  const [details, setDetails] = useState<Category | null>(null)
  const [editingTx, setEditingTx] = useState<Transaction | null>(null)
  const [toDelete, setToDelete] = useState<Category | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [limitText, setLimitText] = useState('')

  const openForm = (c: Partial<Category>) => {
    setForm(c)
    setLimitText(c.budget_limit ? String(c.budget_limit).replace('.', ',') : '')
  }

  const monthTx = useMemo(() => transactions.filter(t => isInMonth(t.date, month)), [transactions, month])

  const rows = useMemo(
    () =>
      categories
        .filter(c => c.type === type)
        .map(c => {
          const list = monthTx.filter(t => t.type === type && matches(t, c))
          return { cat: c, spent: list.reduce((s, t) => s + (Number(t.amount) || 0), 0), count: list.length }
        })
        .sort((a, b) => b.spent - a.spent || a.cat.name.localeCompare(b.cat.name)),
    [categories, monthTx, type]
  )
  const active = rows.filter(r => !r.cat.is_archived)
  const archived = rows.filter(r => r.cat.is_archived)

  const totalSpent = active.reduce((s, r) => s + r.spent, 0)
  const totalLimit = active.reduce((s, r) => s + limitOf(r.cat), 0)
  const left = totalLimit - totalSpent

  const hasAnyTransaction = (c: Category) => allTransactions.some(t => matches(t, c))

  const save = async () => {
    if (!form?.name?.trim()) {
      showToast('Dê um nome para a categoria.', 'error')
      return
    }
    const ok = await upsertCategory({ ...form, name: form.name.trim(), type: form.type || type, budget_limit: parseAmount(limitText) })
    if (ok) {
      showToast(form.id ? 'Categoria atualizada' : 'Categoria criada', 'success')
      setForm(null)
    }
  }

  const setArchived = async (c: Category, value: boolean) => {
    const ok = await upsertCategory({ ...c, is_archived: value })
    if (ok) {
      showToast(value ? 'Categoria arquivada. Os lançamentos continuam no extrato.' : 'Categoria restaurada', 'success')
      setDetails(null)
    }
  }

  return (
    <>
      <TopBar
        title="Orçamento"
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
        <Segmented<TransactionType>
          value={type}
          onChange={setType}
          className="mb-4 md:max-w-md"
          options={(['expense', 'income', 'investment'] as TransactionType[]).map(v => ({ value: v, label: LABELS[v].tab }))}
        />

        {/* Resumo */}
        <Card className="p-4 mb-5">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-muted">{type === 'expense' ? 'Gasto no mês' : type === 'income' ? 'Recebido no mês' : 'Investido no mês'}</p>
              <Amount value={totalSpent} className="block text-2xl font-semibold text-ink" />
            </div>
            {totalLimit > 0 && (
              <div className="text-right min-w-0">
                <p className="text-xs text-muted">{type === 'expense' ? (left >= 0 ? 'Ainda pode gastar' : 'Acima do limite') : 'Previsto'}</p>
                <Amount
                  value={type === 'expense' ? left : totalLimit}
                  className={cx('block text-base font-semibold', type === 'expense' && left < 0 ? 'text-expense' : 'text-ink')}
                />
              </div>
            )}
          </div>
          {totalLimit > 0 && (
            <div className="mt-3">
              <ProgressBar value={totalSpent} max={totalLimit} danger={type === 'expense' && left < 0} />
            </div>
          )}
        </Card>

        {active.length === 0 ? (
          <Card>
            <EmptyState icon={<PieChart size={22} />} title={`Nenhuma ${LABELS[type].one}`} text="Crie a primeira para organizar seus lançamentos." />
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {active.map(({ cat, spent, count }) => {
              const limit = limitOf(cat)
              const over = type === 'expense' && limit > 0 && spent > limit
              const near = type === 'expense' && limit > 0 && !over && spent >= limit * 0.9
              return (
                <Card key={cat.id} onClick={() => setDetails(cat)} className="p-3.5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-surface-2 flex items-center justify-center text-lg shrink-0">{cat.icon || '📁'}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-base font-medium text-ink truncate">{cat.name}</p>
                        <Amount value={spent} className={cx('text-base font-semibold', over ? 'text-expense' : 'text-ink')} />
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-xs text-muted">
                          {count} {count === 1 ? 'lançamento' : 'lançamentos'}
                        </p>
                        {limit > 0 && (
                          <p className={cx('text-xs', over ? 'text-expense font-semibold' : near ? 'text-warn font-semibold' : 'text-muted')}>
                            {over ? 'passou de ' : 'de '}
                            <Amount value={limit} hidden="•••" />
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                  {limit > 0 && (
                    <div className="mt-2.5">
                      <ProgressBar value={spent} max={limit} danger={over} />
                    </div>
                  )}
                </Card>
              )
            })}
          </div>
        )}

        <div className="mt-4 flex flex-col md:flex-row gap-2">
          <Button variant="secondary" className="md:max-w-xs" onClick={() => openForm({ type, budget_limit: 0, icon: '📁' })}>
            <Plus size={18} /> Nova {LABELS[type].one}
          </Button>
          <Button variant="ghost" className="md:max-w-xs" onClick={() => setRulesOpen(true)}>
            <Wand2 size={18} /> Regras automáticas
          </Button>
        </div>

        {archived.length > 0 && (
          <div className="mt-6">
            <button type="button" onClick={() => setShowArchived(v => !v)} className="flex items-center gap-1.5 text-sm font-medium text-muted px-1 py-1">
              Arquivadas ({archived.length})
              <ChevronDown size={16} className={cx('transition', showArchived && 'rotate-180')} />
            </button>
            {showArchived && (
              <Card className="mt-2 px-4 divide-y divide-line">
                {archived.map(({ cat }) => (
                  <div key={cat.id} className="flex items-center gap-3 py-2.5">
                    <span className="text-lg">{cat.icon || '📁'}</span>
                    <span className="flex-1 text-base text-muted truncate">{cat.name}</span>
                    <button type="button" onClick={() => setArchived(cat, false)} className="text-sm font-medium text-accent flex items-center gap-1 py-1">
                      <ArchiveRestore size={16} /> Restaurar
                    </button>
                  </div>
                ))}
              </Card>
            )}
          </div>
        )}
      </Page>

      <CategorySheet
        category={details}
        transactions={monthTx.filter(t => t.type === type)}
        month={month}
        onClose={() => setDetails(null)}
        onEdit={setEditingTx}
        footer={
          details && (
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  openForm(details)
                  setDetails(null)
                }}
              >
                <Pencil size={17} /> Editar
              </Button>
              {hasAnyTransaction(details) ? (
                <Button variant="secondary" onClick={() => setArchived(details, true)}>
                  <Archive size={17} /> Arquivar
                </Button>
              ) : (
                <Button
                  variant="dangerSoft"
                  onClick={() => {
                    setToDelete(details)
                    setDetails(null)
                  }}
                >
                  <Trash2 size={17} /> Excluir
                </Button>
              )}
            </div>
          )
        }
      />

      {/* Criar / editar categoria */}
      <Sheet
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Editar categoria' : 'Nova categoria'}
        footer={<Button onClick={save}>{form?.id ? 'Salvar' : 'Criar categoria'}</Button>}
      >
        {form && (
          <div className="space-y-4">
            <div className="flex gap-2">
              <div className="w-12 h-12 rounded-2xl bg-surface-2 flex items-center justify-center text-2xl shrink-0">{form.icon || '📁'}</div>
              <input
                className={inputClass}
                placeholder="Nome"
                aria-label="Nome da categoria"
                value={form.name ?? ''}
                onChange={e => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-8 gap-1.5">
              {EMOJIS.map(e => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setForm({ ...form, icon: e })}
                  className={cx('h-10 rounded-xl text-lg flex items-center justify-center', form.icon === e ? 'bg-primary-soft ring-2 ring-primary' : 'bg-surface-2')}
                >
                  {e}
                </button>
              ))}
            </div>
            <Field label="Ou digite outro emoji">
              <input className={inputClass} value={form.icon ?? ''} maxLength={4} onChange={e => setForm({ ...form, icon: e.target.value })} />
            </Field>
            <Field label={LABELS[(form.type || type) as TransactionType].limit} hint="Deixe 0 para não acompanhar limite.">
              <input
                className={inputClass}
                inputMode="decimal"
                placeholder="0,00"
                value={limitText}
                onChange={e => setLimitText(e.target.value)}
              />
            </Field>
          </div>
        )}
      </Sheet>

      <ConfirmSheet
        open={!!toDelete}
        title="Excluir categoria?"
        text="Ela não tem nenhum lançamento, então nada mais é afetado."
        confirmLabel="Excluir"
        onClose={() => setToDelete(null)}
        onConfirm={async () => {
          if (toDelete && (await deleteCategory(toDelete.id))) showToast('Categoria excluída', 'success')
          setToDelete(null)
        }}
      />

      <RulesSheet open={rulesOpen} onClose={() => setRulesOpen(false)} />

      {editingTx && <AddTransaction editingTransaction={editingTx} onClose={() => setEditingTx(null)} />}
    </>
  )
}
