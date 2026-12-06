import type { Transaction } from '../types/finance'
import { supabase } from './supabase'
import { addMonths } from 'date-fns'
import { dateForDayInMonth, splitInstallments } from './finance'

export type TransactionInput = {
  householdId: string
  categoryId: string | null
  description: string
  amount: number
  date: string
  type: string
  isRecurring?: boolean
  recurrenceRule?: string
  installmentTotal?: number
  createdBy: string
  createdByUserId?: string | null
  paymentMethod?: string
  categoryName?: string | null
  accountId?: string | null
}

export async function createTransactionWithInstallments(input: TransactionInput) {
  const { installmentTotal = 1, amount, date, householdId } = input
  
  const isInstallment = installmentTotal > 1
  // id único que liga todas as parcelas da mesma compra
  const groupId = isInstallment ? crypto.randomUUID() : null

  // O valor informado é o TOTAL da compra: divide em parcelas com centavos exatos
  // (a diferença de arredondamento vai na 1ª parcela)
  const values = splitInstallments(amount, installmentTotal)

  const transactionsToInsert = []
  const startDate = new Date(date + 'T12:00:00')
  const startDay = startDate.getDate()

  for (let i = 1; i <= installmentTotal; i++) {
    // Mesmo dia nos meses seguintes; se o mês não tiver esse dia (ex.: 31), usa o último dia
    const isoDate = dateForDayInMonth(addMonths(startDate, i - 1), startDay)

    transactionsToInsert.push({
      household_id: householdId,
      category_id: input.categoryId || null,
      category: input.categoryName ?? null,
      account_id: input.accountId ?? null,
      description: isInstallment ? `${input.description} (${i}/${installmentTotal})` : input.description,
      amount: values[i - 1],
      date: isoDate,
      type: input.type,
      is_recurring: input.isRecurring || false,
      recurrence_rule: input.recurrenceRule || null,
      installment_total: isInstallment ? installmentTotal : null,
      installment_current: isInstallment ? i : null,
      installment_group_id: groupId,
      paid: false, 
      created_by: input.createdBy,
      created_by_user_id: input.createdByUserId ?? null,
      source: 'manual',
      payment_method: input.paymentMethod || null
    })
  }

  return await supabase.from('transactions').insert(transactionsToInsert)
}

export async function updateInstallmentGroup(
  transactionId: string, 
  groupId: string | null, 
  householdId: string,
  updatedData: Partial<Transaction>,
  scope: 'single' | 'future' | 'all',
  currentInstallmentIndex: number
) {
  if (scope === 'single' || !groupId) {
     return await supabase
       .from('transactions')
       .update(updatedData)
       .eq('id', transactionId)
       .eq('household_id', householdId)
  }
  
  const { description, amount, category_id, category, type, payment_method, date } = updatedData

  const payload: Partial<Transaction> = {}
  if (amount !== undefined) payload.amount = amount
  if (category_id !== undefined) payload.category_id = category_id
  if (category !== undefined) payload.category = category
  if (type !== undefined) payload.type = type
  if (payment_method !== undefined) payload.payment_method = payment_method
  if (updatedData.account_id !== undefined) payload.account_id = updatedData.account_id

  let query = supabase
    .from('transactions')
    .update(payload)
    .eq('installment_group_id', groupId)
    .eq('household_id', householdId)

  if (scope === 'future') {
    query = query.gte('installment_current', currentInstallmentIndex)
  }

  const res = await query
  if (res.error) return res

  // Update description for group items if description changed
  if (description) {
    let fetchQuery = supabase
      .from('transactions')
      .select('id, installment_current, installment_total')
      .eq('installment_group_id', groupId)
      .eq('household_id', householdId)

    if (scope === 'future') {
      fetchQuery = fetchQuery.gte('installment_current', currentInstallmentIndex)
    }

    const { data: groupItems } = await fetchQuery
    if (groupItems) {
      const cleanDesc = description.replace(/\s*\(\d+\/\d+\)$/, '').trim()
      for (const item of groupItems) {
        const itemDesc = item.installment_total && item.installment_current
          ? `${cleanDesc} (${item.installment_current}/${item.installment_total})`
          : cleanDesc
        await supabase.from('transactions').update({ description: itemDesc }).eq('id', item.id)
      }
    }
  }

  // Update date for the current transaction
  if (date) {
    await supabase.from('transactions').update({ date }).eq('id', transactionId).eq('household_id', householdId)
  }

  return res
}
