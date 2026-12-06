import { endOfMonth, format, getDaysInMonth, startOfMonth } from 'date-fns'
import type { Transaction } from '../types/finance'

export const formatBRL = (value: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0)

// Data de lançamento (yyyy-MM-dd) como Date ao meio-dia, sem salto de fuso
export const parseTxDate = (date: string) => new Date(date.slice(0, 10) + 'T12:00:00')

export const isInMonth = (date: string, month: Date) => {
  const d = parseTxDate(date)
  return d >= startOfMonth(month) && d <= endOfMonth(month)
}

// Saldo único usado por todas as telas: receitas − gastos − investimentos
export function summarize(transactions: Transaction[]) {
  let income = 0
  let expense = 0
  let investment = 0
  for (const t of transactions) {
    const v = Number(t.amount) || 0
    if (t.type === 'income') income += v
    else if (t.type === 'expense') expense += v
    else if (t.type === 'investment') investment += v
  }
  return { income, expense, investment, balance: income - expense - investment }
}

// Divide um total em parcelas com centavos exatos; a diferença vai na 1ª parcela.
// Ex.: 100 em 3x → [33.34, 33.33, 33.33]
export function splitInstallments(total: number, count: number): number[] {
  const n = Math.max(1, Math.floor(count))
  const cents = Math.round(total * 100)
  const base = Math.floor(cents / n)
  const remainder = cents - base * n
  return Array.from({ length: n }, (_, i) => (i === 0 ? base + remainder : base) / 100)
}

// Data do dia `day` dentro do mês de `month`, limitada ao último dia (ex.: dia 31 em fevereiro → 28/29)
export function dateForDayInMonth(month: Date, day: number) {
  const safeDay = Math.min(Math.max(1, day || 1), getDaysInMonth(month))
  return format(new Date(month.getFullYear(), month.getMonth(), safeDay), 'yyyy-MM-dd')
}

// Converte o texto digitado em número: "1.234,56" → 1234.56 ; "182,40" → 182.4 ; "182.4" → 182.4
export function parseAmount(v: string) {
  const clean = v.replace(/[^\d,.-]/g, '')
  const normalized = clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean
  const n = parseFloat(normalized)
  return isNaN(n) ? 0 : n
}

// Descrição sem o prefixo antigo "PAGAMENTO:" das contas fixas
export const cleanDescription = (d: string) => d.replace(/^PAGAMENTO:\s*/i, '')
