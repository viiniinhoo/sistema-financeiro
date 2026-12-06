import { useMemo } from 'react'
import { History } from 'lucide-react'
import { format, differenceInCalendarDays } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { useProfile } from '../contexts/ProfileContext'
import { usePeople } from '../hooks/usePeople'
import { Amount, Card, IconTile, SectionTitle } from './ui'
import { cx } from './ui/styles'
import { cleanDescription, parseTxDate } from '../lib/finance'
import type { Transaction } from '../types/finance'

function relativeDay(date: Date) {
  const days = differenceInCalendarDays(new Date(), date)
  if (days <= 0) return 'hoje'
  if (days === 1) return 'ontem'
  return `há ${days} dias`
}

type PersonSummary = {
  key: string
  name: string
  isMe: boolean
  last: Transaction
  lastAt: Date
  latestDate: string
}

// Último cadastro manual de cada pessoa, para retomar os lançamentos depois de uma pausa
export function LastEntryCard({ transactions }: { transactions: Transaction[] }) {
  const { profile } = useProfile()
  const { people, ownerOf, nameOf } = usePeople()
  const remindAfter = profile?.remind_after_days ?? 3

  const list = useMemo(() => {
    const map = new Map<string, PersonSummary>()
    for (const t of transactions) {
      // Lançamentos automáticos (recorrentes) e parcelas futuras não contam como cadastro
      if (t.source === 'recurring' || t.created_by?.toLowerCase() === 'assinatura') continue
      if (t.installment_current && t.installment_current > 1) continue
      if (!t.created_at || !t.date) continue
      const key = ownerOf(t) || (t.created_by ?? '').toLowerCase()
      if (!key) continue
      const at = new Date(t.created_at)
      const cur = map.get(key)
      if (!cur) {
        map.set(key, {
          key,
          name: nameOf(t),
          isMe: people.some(p => p.userId === key && p.isMe),
          last: t,
          lastAt: at,
          latestDate: t.date,
        })
        continue
      }
      if (at > cur.lastAt) {
        cur.last = t
        cur.lastAt = at
      }
      if (t.date > cur.latestDate) cur.latestDate = t.date
    }
    return [...map.values()].sort((a, b) => Number(b.isMe) - Number(a.isMe) || b.lastAt.getTime() - a.lastAt.getTime())
  }, [transactions, ownerOf, nameOf, people])

  if (list.length === 0) return null

  return (
    <section className="mb-5">
      <SectionTitle>Último cadastro</SectionTitle>
      <Card className="divide-y divide-line">
        {list.map(p => {
          const stale = differenceInCalendarDays(new Date(), p.lastAt) >= remindAfter
          return (
            <div key={p.key} className="p-3.5 flex items-start gap-3">
              <IconTile tone={stale ? 'warn' : 'primary'}>
                <History size={18} />
              </IconTile>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-base font-semibold text-ink">
                    {p.name}
                    {p.isMe && <span className="text-xs font-medium text-muted ml-1">(você)</span>}
                  </p>
                  <p className={cx('text-xs whitespace-nowrap', stale ? 'text-warn font-semibold' : 'text-muted')}>
                    {relativeDay(p.lastAt)} · {format(p.lastAt, 'dd/MM')}
                  </p>
                </div>
                <p className="text-sm text-muted mt-0.5 truncate">
                  <span className="text-ink">{cleanDescription(p.last.description)}</span> ·{' '}
                  <Amount value={p.last.amount} /> · {format(parseTxDate(p.last.date), 'dd/MM')}
                </p>
                <p className="text-xs text-muted mt-1">
                  Lançamentos até{' '}
                  <span className="font-semibold text-accent">
                    {format(parseTxDate(p.latestDate), "dd 'de' MMMM", { locale: ptBR })}
                  </span>
                </p>
              </div>
            </div>
          )
        })}
      </Card>
    </section>
  )
}
