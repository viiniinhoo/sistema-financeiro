import type { RecurringItem, Transaction } from '../types/finance'

// Texto comparável: minúsculas, sem acento, sem espaço nem pontuação ("Amazon Prime" → "amazonprime")
const compact = (s: string | null | undefined) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

// Um lançamento (ex.: "NETFLIX.COM" vindo do banco) parece ser este recorrente?
// Nome do recorrente dentro da descrição e valor parecido (até 15% ou R$ 2 de diferença).
export function looksLikeRecurring(t: Pick<Transaction, 'description' | 'amount' | 'type'>, item: Pick<RecurringItem, 'name' | 'amount'>) {
  if (t.type !== 'expense') return false
  const name = compact(item.name)
  if (name.length < 3 || !compact(t.description).includes(name)) return false
  const a = Number(t.amount) || 0
  const b = Number(item.amount) || 0
  return Math.abs(a - b) <= Math.max(2, b * 0.15)
}
