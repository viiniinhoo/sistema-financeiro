import { useMemo } from 'react'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Amount, ProgressBar, Sheet } from './ui'
import { cx } from './ui/styles'
import { TransactionRow } from './TransactionRow'
import type { Category, Transaction } from '../types/finance'

// Lançamentos de uma categoria no mês (Início e Orçamento)
export function CategorySheet({
  category,
  transactions,
  month,
  onClose,
  onEdit,
  footer,
}: {
  category: Category | null
  transactions: Transaction[] // já filtrados pelo mês
  month: Date
  onClose: () => void
  onEdit?: (t: Transaction) => void
  footer?: React.ReactNode
}) {
  const list = useMemo(() => {
    if (!category) return []
    return transactions
      .filter(t => t.category_id === category.id || (!t.category_id && t.category === category.name))
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [category, transactions])

  const total = list.reduce((s, t) => s + (Number(t.amount) || 0), 0)
  const limit = category?.budget_limit || 0
  const over = limit > 0 && total > limit

  return (
    <Sheet open={!!category} onClose={onClose} title={category ? `${category.icon || '📁'} ${category.name}` : ''} footer={footer}>
      {category && (
        <>
          <div className="rounded-2xl bg-surface-2 p-4 mb-2">
            <p className="text-xs text-muted first-letter:uppercase">{format(month, 'MMMM yyyy', { locale: ptBR })}</p>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <Amount value={total} className={cx('text-xl font-semibold', over ? 'text-expense' : 'text-ink')} />
              {limit > 0 && (
                <span className="text-sm text-muted">
                  de <Amount value={limit} hidden="•••" />
                </span>
              )}
            </div>
            {limit > 0 && (
              <div className="mt-2.5">
                <ProgressBar value={total} max={limit} danger={over} />
              </div>
            )}
          </div>
          <div className="divide-y divide-line">
            {list.length === 0 && <p className="text-sm text-muted text-center py-8">Nenhum lançamento nesta categoria no mês.</p>}
            {list.map(t => (
              <TransactionRow
                key={t.id}
                t={t}
                extra={format(new Date(t.date + 'T12:00:00'), 'dd/MM')}
                onClick={
                  onEdit
                    ? () => {
                        onClose()
                        onEdit(t)
                      }
                    : undefined
                }
              />
            ))}
          </div>
        </>
      )}
    </Sheet>
  )
}
