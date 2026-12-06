import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { differenceInCalendarDays, format } from 'date-fns'
import { AlertTriangle, CalendarClock, ChevronRight, CreditCard, History, Inbox } from 'lucide-react'
import { useFinanceData } from '../hooks/useFinanceData'
import { useProfile } from '../contexts/ProfileContext'
import { usePeople } from '../hooks/usePeople'
import { cardInvoices } from '../lib/accounts'
import { dateForDayInMonth, formatBRL, isInMonth, parseTxDate } from '../lib/finance'
import { useUI } from '../contexts/UIContext'
import { Card, IconTile } from './ui'

type Alert = { key: string; tone: 'warn' | 'expense'; icon: React.ReactNode; text: string; to: string }

// Avisos do dia no Início: dias sem cadastrar, vencimentos próximos, orçamento estourando, fatura vencendo
export function AlertsCard() {
  const { transactions, balanceTransactions, pendingImports, categories, recurringItems, accounts, isRecurringPaid } = useFinanceData()
  const { profile } = useProfile()
  const { me, ownerOf } = usePeople()
  const { showValues } = useUI()
  const navigate = useNavigate()

  const alerts = useMemo<Alert[]>(() => {
    const now = new Date()
    const list: Alert[] = []
    // 0) Meus importados do banco esperando revisão (cada um revisa os próprios)
    const myPending = me ? pendingImports.filter(t => ownerOf(t) === me.userId).length : pendingImports.length
    if (myPending) {
      list.push({
        key: 'review',
        tone: 'warn',
        icon: <Inbox size={18} />,
        text: `${myPending} lançamento${myPending > 1 ? 's' : ''} do seu banco para revisar.`,
        to: '/revisar',
      })
    }
    const money = (v: number) => (showValues ? formatBRL(v) : 'R$ •••')

    // 1) Eu sem cadastrar há X dias
    const remind = profile?.remind_after_days ?? 3
    if (me) {
      const mine = transactions.filter(
        t => t.source !== 'recurring' && t.created_by?.toLowerCase() !== 'assinatura' && ownerOf(t) === me.userId && t.created_at
      )
      const last = mine.reduce<string | null>((m, t) => (!m || t.created_at > m ? t.created_at : m), null)
      if (last) {
        const days = differenceInCalendarDays(now, new Date(last))
        if (days >= remind) {
          list.push({
            key: 'stale',
            tone: 'warn',
            icon: <History size={18} />,
            text: `Você está há ${days} dias sem cadastrar. Que tal pôr o extrato em dia?`,
            to: '/transacoes',
          })
        }
      }
    }

    // 2) Contas fixas atrasadas ou vencendo nos próximos 3 dias
    const due = recurringItems
      .filter(r => r.is_active && r.kind === 'bill' && !isRecurringPaid(r, now))
      .map(r => ({ r, days: differenceInCalendarDays(parseTxDate(dateForDayInMonth(now, r.day)), now) }))
      .filter(x => x.days <= 3)
    const late = due.filter(x => x.days < 0)
    const soon = due.filter(x => x.days >= 0)
    if (late.length) {
      list.push({
        key: 'late',
        tone: 'expense',
        icon: <CalendarClock size={18} />,
        text: late.length === 1 ? `${late[0].r.name} está atrasada.` : `${late.length} contas fixas atrasadas.`,
        to: '/recorrentes',
      })
    }
    if (soon.length) {
      const s = soon.sort((a, b) => a.days - b.days)[0]
      list.push({
        key: 'soon',
        tone: 'warn',
        icon: <CalendarClock size={18} />,
        text:
          soon.length === 1
            ? `${s.r.name} vence ${s.days === 0 ? 'hoje' : s.days === 1 ? 'amanhã' : `em ${s.days} dias`} (${money(Number(s.r.amount))}).`
            : `${soon.length} contas vencem nos próximos 3 dias.`,
        to: '/recorrentes',
      })
    }

    // 3) Categorias com 90% ou mais do limite no mês
    const monthTx = transactions.filter(t => t.type === 'expense' && isInMonth(t.date, now))
    const hot = categories
      .filter(c => c.type === 'expense' && !c.is_archived && c.budget_limit > 0)
      .map(c => ({
        c,
        pct:
          monthTx
            .filter(t => t.category_id === c.id || (!t.category_id && t.category === c.name))
            .reduce((s, t) => s + (Number(t.amount) || 0), 0) / c.budget_limit,
      }))
      .filter(x => x.pct >= 0.9)
      .sort((a, b) => b.pct - a.pct)
    if (hot.length) {
      const h = hot[0]
      list.push({
        key: 'budget',
        tone: h.pct > 1 ? 'expense' : 'warn',
        icon: <AlertTriangle size={18} />,
        text:
          hot.length === 1
            ? `${h.c.name} ${h.pct > 1 ? 'passou do' : 'chegou a ' + Math.round(h.pct * 100) + '% do'} limite do mês.`
            : `${hot.length} categorias perto ou acima do limite (${h.c.name} em ${Math.round(h.pct * 100)}%).`,
        to: '/categorias',
      })
    }

    // 4) Faturas fechadas vencendo em até 3 dias
    for (const card of accounts.filter(a => a.type === 'credit_card' && !a.is_archived)) {
      const { closed } = cardInvoices(card, balanceTransactions)
      const days = differenceInCalendarDays(parseTxDate(closed.due), now)
      if (closed.total > 0 && days >= 0 && days <= 3) {
        list.push({
          key: `card-${card.id}`,
          tone: 'warn',
          icon: <CreditCard size={18} />,
          text: `Fatura ${card.name} vence ${days === 0 ? 'hoje' : `dia ${format(parseTxDate(closed.due), 'dd/MM')}`}: ${money(closed.total)}.`,
          to: '/contas',
        })
      }
    }
    return list
  }, [transactions, balanceTransactions, pendingImports, categories, recurringItems, accounts, isRecurringPaid, profile, me, ownerOf, showValues])

  if (alerts.length === 0) return null

  return (
    <Card className="mb-5 px-3.5 divide-y divide-line">
      {alerts.map(a => (
        <button key={a.key} type="button" onClick={() => navigate(a.to)} className="w-full flex items-center gap-3 py-3 text-left active:opacity-60">
          <IconTile tone={a.tone} size={34}>
            {a.icon}
          </IconTile>
          <p className="flex-1 text-sm text-ink">{a.text}</p>
          <ChevronRight size={16} className="text-muted shrink-0" />
        </button>
      ))}
    </Card>
  )
}
