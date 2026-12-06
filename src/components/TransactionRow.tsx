import { Amount, IconTile } from './ui'
import { cx } from './ui/styles'
import { useFinanceData } from '../hooks/useFinanceData'
import { usePeople } from '../hooks/usePeople'
import type { Transaction } from '../types/finance'
import { cleanDescription } from '../lib/finance'

// Linha de lançamento usada no Início, no Extrato e nos detalhes de categoria
export function TransactionRow({
  t,
  onClick,
  showPerson = true,
  extra,
}: {
  t: Transaction
  onClick?: () => void
  showPerson?: boolean
  extra?: string
}) {
  const { categories } = useFinanceData()
  const { nameOf } = usePeople()
  const cat = categories.find(c => c.id === t.category_id) || categories.find(c => c.name === t.category)
  const tone = t.type === 'income' ? 'income' : t.type === 'investment' ? 'primary' : 'neutral'

  const meta = [
    cat?.name || t.category || 'Sem categoria',
    showPerson ? nameOf(t) : null,
    t.installment_total && t.installment_total > 1 && !t.description.includes(`/${t.installment_total})`)
      ? `${t.installment_current}/${t.installment_total}`
      : null,
    extra,
  ].filter(Boolean)

  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cx('w-full flex items-center gap-3 py-2.5 text-left', onClick && 'active:opacity-60')}
    >
      <IconTile tone={tone} size={40}>
        <span className="text-lg leading-none">{cat?.icon || (t.type === 'income' ? '💰' : t.type === 'investment' ? '📈' : '🧾')}</span>
      </IconTile>
      <div className="min-w-0 flex-1">
        <p className="text-base font-medium text-ink truncate">{cleanDescription(t.description)}</p>
        <p className="text-xs text-muted truncate">{meta.join(' · ')}</p>
      </div>
      <Amount
        value={t.amount}
        sign={t.type === 'income' ? '+' : '-'}
        className={cx(
          'text-base font-semibold',
          t.type === 'income' ? 'text-income' : t.type === 'investment' ? 'text-accent' : 'text-ink'
        )}
      />
    </Tag>
  )
}
