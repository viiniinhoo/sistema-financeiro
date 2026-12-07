import { addMonths, format, getDaysInMonth } from 'date-fns'
import type { Account, AccountType, Transaction } from '../types/finance'

export const ACCOUNT_TYPES: Record<AccountType, { label: string; icon: string }> = {
  checking: { label: 'Conta corrente', icon: '🏦' },
  savings: { label: 'Poupança', icon: '🐷' },
  credit_card: { label: 'Cartão de crédito', icon: '💳' },
  cash: { label: 'Dinheiro', icon: '💵' },
  investment: { label: 'Investimentos', icon: '📈' },
}

const ymd = (d: Date) => format(d, 'yyyy-MM-dd')
const today = () => ymd(new Date())

// Dia `day` no mês de `ref`, limitado ao último dia do mês
const dayIn = (ref: Date, day: number) =>
  new Date(ref.getFullYear(), ref.getMonth(), Math.min(Math.max(1, day), getDaysInMonth(ref)), 12)

// Saldo de hoje: saldo inicial + entradas − saídas dos lançamentos ligados à conta (até hoje).
// Conta também os ignorados (fatura paga, caixinha, transferência): saíram de verdade da conta,
// e é assim que a sincronização acerta o saldo inicial para bater com o banco.
export function accountBalance(acc: Account, txs: Transaction[]) {
  const t0 = today()
  let bal = Number(acc.initial_balance) || 0
  for (const t of txs) {
    if (t.account_id !== acc.id || t.date.slice(0, 10) > t0) continue
    const v = Number(t.amount) || 0
    if (t.type === 'income') bal += v
    else if (t.type === 'expense') bal -= v
    else if (t.type === 'investment') bal += acc.type === 'investment' ? v : -v
  }
  return bal
}

export type Invoice = {
  start: string // primeiro dia de compras (yyyy-MM-dd)
  closing: string // dia do fechamento (última compra que entra)
  due: string // vencimento
  total: number
  items: Transaction[]
}

// Fatura que fecha no mês de `closingRef`.
// Compras de (fechamento anterior + 1 dia) até o dia do fechamento, inclusive.
export function invoiceFor(card: Account, txs: Transaction[], closingRef: Date): Invoice {
  const closingDay = card.closing_day || 1
  const dueDay = card.due_day || closingDay
  const closing = dayIn(closingRef, closingDay)
  const prevClosing = dayIn(addMonths(closingRef, -1), closingDay)
  const start = new Date(prevClosing)
  start.setDate(start.getDate() + 1)
  // Vencimento depois do fechamento: no mesmo mês se o dia vier depois, senão no mês seguinte
  const due = dueDay > closingDay ? dayIn(closingRef, dueDay) : dayIn(addMonths(closingRef, 1), dueDay)

  const s = ymd(start)
  const c = ymd(closing)
  const items = txs.filter(t => t.account_id === card.id && t.status !== 'ignored' && t.date.slice(0, 10) >= s && t.date.slice(0, 10) <= c)
  const total = items.reduce((sum, t) => sum + (t.type === 'income' ? -1 : 1) * (Number(t.amount) || 0), 0)
  return { start: s, closing: c, due: ymd(due), total, items }
}

// Fatura aberta (ainda recebendo compras) e a última fechada
export function cardInvoices(card: Account, txs: Transaction[]) {
  const now = new Date()
  const closingThisMonth = ymd(dayIn(now, card.closing_day || 1))
  const openRef = today() <= closingThisMonth ? now : addMonths(now, 1)
  const open = invoiceFor(card, txs, openRef)
  const closed = invoiceFor(card, txs, addMonths(openRef, -1))
  // Fatura fechada paga: o banco mandou o pagamento no próprio cartão depois do fechamento
  // (entra já ignorado) somando o total, ou já passou do vencimento.
  const paidAmount = txs
    .filter(t => t.account_id === card.id && t.status === 'ignored' && t.type === 'income' && t.date.slice(0, 10) > closed.closing)
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0)
  const paidByBank = closed.total > 0 && paidAmount >= closed.total - 1
  const closedPaid = paidByBank || closed.due < today()
  // Limite usado: tudo que ainda não foi pago. Parcelas futuras também ocupam o limite.
  const used = txs
    .filter(t => t.account_id === card.id && t.status !== 'ignored')
    .filter(t => (closedPaid ? t.date.slice(0, 10) > closed.closing : t.date.slice(0, 10) >= closed.start))
    .reduce((sum, t) => sum + (t.type === 'income' ? -1 : 1) * (Number(t.amount) || 0), 0)
  return { open, closed, used, closedPaid, paidByBank }
}

// Data do cartão em que uma compra entra, para a prévia no lançamento
export function invoiceDueFor(card: Account, date: string) {
  const d = new Date(date.slice(0, 10) + 'T12:00:00')
  const closingThis = ymd(dayIn(d, card.closing_day || 1))
  const ref = date.slice(0, 10) <= closingThis ? d : addMonths(d, 1)
  return invoiceFor(card, [], ref).due
}
