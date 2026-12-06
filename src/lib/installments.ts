import { addMonths } from 'date-fns'
import { dateForDayInMonth, parseTxDate } from './finance'
import type { Transaction } from '../types/finance'

export const PROJECTED_NOTE = 'Parcela prevista: criada ao confirmar a compra parcelada vinda do banco'

// Tira "1/10", "(1/10)" ou "- 1/10" do fim da descrição do banco
const baseDescription = (d: string) => d.replace(/\s*[-(]?\s*\d{1,2}\s*\/\s*\d{1,2}\s*\)?\s*$/, '').trim() || d

// Compra parcelada vinda do banco (ex.: "Loja 1/10"): o banco manda só a parcela do mês.
// Ao confirmar, as parcelas seguintes são criadas nos meses seguintes, no mesmo dia,
// como no lançamento parcelado feito à mão. Se o banco mandar a parcela depois,
// a sincronização reconhece a que já existe e não importa de novo.
export function nextInstallments(t: Transaction, groupId: string, overrides: Partial<Transaction> = {}) {
  const total = t.installment_total ?? 0
  const current = t.installment_current ?? 0
  if (total < 2 || current < 1 || current >= total) return []
  const first = parseTxDate(t.date)
  const day = first.getDate()
  const base = baseDescription(t.description)
  const rows = []
  for (let k = current + 1; k <= total; k++) {
    rows.push({
      household_id: t.household_id,
      account_id: t.account_id,
      description: `${base} (${k}/${total})`,
      amount: Number(t.amount) || 0,
      type: t.type,
      date: dateForDayInMonth(addMonths(first, k - current), day),
      category_id: overrides.category_id ?? t.category_id,
      category: overrides.category ?? t.category,
      payment_method: t.payment_method,
      created_by: t.created_by,
      created_by_user_id: t.created_by_user_id,
      installment_current: k,
      installment_total: total,
      installment_group_id: groupId,
      source: 'open_finance' as const,
      status: 'confirmed' as const,
      notes: PROJECTED_NOTE,
    })
  }
  return rows
}
