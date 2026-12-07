import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { format } from 'date-fns'
import { supabase } from '../lib/supabase'
import { useAuth } from './AuthContext'
import { useToast } from './ToastContext'
import { dateForDayInMonth, isInMonth } from '../lib/finance'
import { looksLikeRecurring } from '../lib/recurring'
import { nextInstallments } from '../lib/installments'
import type {
  Account,
  BankConnection,
  Category,
  CategoryRule,
  FixedBillView,
  RecurringItem,
  SubscriptionView,
  Transaction,
} from '../types/finance'

type DeleteScope = 'single' | 'future' | 'all'

type FinanceDataContextType = {
  // Só lançamentos confirmados: é o que entra em saldo, extrato e relatórios
  transactions: Transaction[]
  // Importados do Open Finance esperando revisão (fora das contas até confirmar)
  pendingImports: Transaction[]
  // Importados marcados como ignorados (fora das contas); usados para reconhecer o outro lado de uma transferência
  ignoredImports: Transaction[]
  bankConnections: BankConnection[]
  categories: Category[]
  recurringItems: RecurringItem[]
  accounts: Account[]
  categoryRules: CategoryRule[]
  // Visões no formato das telas atuais (Calendário / Assinaturas)
  fixedBills: FixedBillView[]
  subscriptions: SubscriptionView[]
  loading: boolean
  isSyncing: boolean
  refreshData: () => Promise<void>
  isRecurringPaid: (item: RecurringRef, month: Date) => boolean
  // Lançamento que pagou o recorrente no mês (manual, do app ou vindo do banco)
  recurringPaymentIn: (item: RecurringRef, month: Date) => Transaction | undefined
  toggleBillPaid: (itemId: string, isPaid: boolean, date: Date) => Promise<void>
  upsertCategory: (cat: Partial<Category> & { name: string }) => Promise<boolean>
  deleteCategory: (id: string) => Promise<boolean>
  deleteTransaction: (id: string, groupId?: string | null, scope?: DeleteScope, currentInstallmentIndex?: number) => Promise<boolean>
  upsertFixedBill: (bill: Partial<FixedBillView> & { name: string; amount: number }) => Promise<boolean>
  deleteFixedBill: (id: string) => Promise<boolean>
  upsertSubscription: (sub: Partial<SubscriptionView> & { name: string; amount: number }) => Promise<boolean>
  deleteSubscription: (id: string) => Promise<boolean>
  toggleSubscriptionActive: (id: string, isActive: boolean) => Promise<boolean>
  // Tela Recorrentes (unificada)
  upsertRecurring: (item: Partial<RecurringItem> & { name: string; amount: number; kind: RecurringItem['kind'] }) => Promise<boolean>
  deleteRecurring: (id: string) => Promise<boolean>
  // Contas e cartões
  upsertAccount: (acc: Partial<Account> & { name: string; type: Account['type'] }) => Promise<boolean>
  // Regras de categoria ("descrição contém X → categoria Y")
  upsertRule: (rule: Partial<CategoryRule> & { pattern: string; category_id: string }) => Promise<boolean>
  deleteRule: (id: string) => Promise<boolean>
  // Open Finance
  callPluggy: (action: 'status' | 'link' | 'sync', payload?: Record<string, unknown>) => Promise<PluggyResult>
  // Confirma ou ignora importados (nunca apaga). Ex.: { status: 'confirmed', category_id }
  reviewImports: (ids: string[], changes: Partial<Transaction>) => Promise<boolean>
  // Todos os lançamentos, inclusive ignorados: saldo das contas e fatura (ignorar tira dos gastos,
  // mas o dinheiro da fatura paga, da caixinha ou da transferência saiu de verdade da conta)
  balanceTransactions: Transaction[]
}

export type PluggyResult = {
  ok?: boolean
  error?: string
  configured?: boolean
  imported?: number
  ignored?: number
  accounts?: number
  institution?: string | null
  errors?: string[]
}

type RecurringRef = { id: string; name: string; amount?: number }

const FinanceDataContext = createContext<FinanceDataContextType | null>(null)

const ERRO_SALVAR = 'Não foi possível salvar. Verifique a conexão e tente de novo.'
const ERRO_EXCLUIR = 'Não foi possível excluir. Verifique a conexão e tente de novo.'

// O Supabase devolve no máximo 1.000 linhas por consulta: busca os lançamentos em páginas
async function fetchAllTransactions(householdId: string) {
  const PAGE = 1000
  const all: Transaction[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('transactions')
      .select('*')
      .eq('household_id', householdId)
      .order('date', { ascending: false })
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) return { data: null, error }
    all.push(...((data ?? []) as Transaction[]))
    if (!data || data.length < PAGE) return { data: all, error: null }
  }
}

export function FinanceDataProvider({ children }: { children: React.ReactNode }) {
  const { householdId, user } = useAuth()
  const { showToast } = useToast()
  const [allTransactions, setTransactions] = useState<Transaction[]>([])
  const [bankConnections, setBankConnections] = useState<BankConnection[]>([])
  const transactions = useMemo(() => allTransactions.filter(t => !t.status || t.status === 'confirmed'), [allTransactions])
  const pendingImports = useMemo(() => allTransactions.filter(t => t.status === 'pending_review'), [allTransactions])
  const ignoredImports = useMemo(() => allTransactions.filter(t => t.status === 'ignored'), [allTransactions])
  const balanceTransactions = allTransactions
  const [categories, setCategories] = useState<Category[]>([])
  const [recurringItems, setRecurringItems] = useState<RecurringItem[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [categoryRules, setCategoryRules] = useState<CategoryRule[]>([])
  const [loading, setLoading] = useState(true)
  const [isSyncing, setIsSyncing] = useState(false)
  const autoPostRunning = useRef(false)

  const categoryIdByName = useCallback(
    (name: string | null | undefined) =>
      name ? categories.find(c => c.name.toLowerCase() === name.toLowerCase())?.id ?? null : null,
    [categories]
  )

  // Lançamento deste recorrente no mês: pelo vínculo, pelo nome igual (dados antigos)
  // ou pelo que veio do banco com nome parecido e valor próximo (ex.: "NETFLIX.COM")
  const postingInMonth = (txs: Transaction[], item: RecurringRef, month: Date) =>
    txs.find(
      t =>
        isInMonth(t.date, month) &&
        (t.recurring_item_id === item.id ||
          (!t.recurring_item_id &&
            (t.description.trim().toLowerCase() === item.name.trim().toLowerCase() ||
              (item.amount !== undefined && looksLikeRecurring(t, { name: item.name, amount: item.amount })))))
    )
  const hasPostingInMonth = (txs: Transaction[], item: RecurringRef, month: Date) => !!postingInMonth(txs, item, month)

  // Assinaturas ativas com lançamento automático: lança a do mês atual se ainda não existir
  const autoPostSubscriptions = async (items: RecurringItem[], txs: Transaction[], cats: Category[], hid: string) => {
    if (autoPostRunning.current) return
    autoPostRunning.current = true
    try {
      const now = new Date()
      const toInsert = items
        // Só o que estiver com "Lançar sozinho todo mês" ligado (pago fora dos bancos conectados)
        .filter(i => i.is_active && i.auto_post)
        .filter(i => !hasPostingInMonth(txs, i, now))
        .map(i => ({
          household_id: hid,
          description: i.name,
          amount: Number(i.amount) || 0,
          type: 'expense' as const,
          date: dateForDayInMonth(now, i.day),
          category: i.category,
          category_id:
            i.category_id ??
            (i.category ? cats.find(c => c.name.toLowerCase() === i.category!.toLowerCase())?.id ?? null : null),
          payment_method: i.payment_method || 'Crédito',
          account_id: i.account_id,
          created_by: 'Assinatura',
          source: 'recurring' as const,
          recurring_item_id: i.id,
        }))

      if (toInsert.length === 0) return
      const { data, error } = await supabase.from('transactions').insert(toInsert).select()
      if (error) {
        console.error('Erro ao lançar assinaturas do mês:', error)
        return
      }
      if (data?.length) setTransactions(prev => [...(data as Transaction[]), ...prev])
    } finally {
      autoPostRunning.current = false
    }
  }

  const refreshData = useCallback(async () => {
    if (!householdId) {
      setTransactions([])
      setCategories([])
      setRecurringItems([])
      setAccounts([])
      setCategoryRules([])
      setBankConnections([])
      setLoading(false)
      return
    }

    setIsSyncing(true)
    try {
      const [transRes, catRes, recRes, accRes, ruleRes, connRes] = await Promise.all([
        fetchAllTransactions(householdId),
        supabase.from('categories').select('*').eq('household_id', householdId).order('name'),
        supabase.from('recurring_items').select('*').eq('household_id', householdId).order('day'),
        supabase.from('accounts').select('*').eq('household_id', householdId).order('name'),
        supabase.from('category_rules').select('*').eq('household_id', householdId).order('priority', { ascending: false }),
        supabase.from('bank_connections').select('*').eq('household_id', householdId).order('created_at'),
      ])

      const firstError = transRes.error || catRes.error || recRes.error || accRes.error || ruleRes.error
      if (firstError) {
        console.error('Erro ao carregar dados:', firstError)
        showToast('Não foi possível carregar os dados. Puxe para atualizar ou tente mais tarde.', 'error')
        return
      }

      const txs = (transRes.data ?? []) as Transaction[]
      const cats = (catRes.data ?? []) as Category[]
      const recs = (recRes.data ?? []) as RecurringItem[]
      setTransactions(txs)
      setCategories(cats)
      setRecurringItems(recs)
      setAccounts((accRes.data ?? []) as Account[])
      setCategoryRules((ruleRes.data ?? []) as CategoryRule[])
      // Conexões: se o script 05 ainda não rodou, a lista só fica vazia
      setBankConnections((connRes.data ?? []) as BankConnection[])

      await autoPostSubscriptions(
        recs,
        txs.filter(t => !t.status || t.status === 'confirmed'),
        cats,
        householdId
      )
    } finally {
      setIsSyncing(false)
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [householdId, showToast])

  useEffect(() => {
    setLoading(true)
    refreshData()
  }, [refreshData])

  // Atualiza ao voltar para o app (ex.: a outra pessoa cadastrou algo)
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshData()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refreshData])

  // ---------------------------------------------------------------------
  // Recorrentes: pago / não pago
  // ---------------------------------------------------------------------
  const isRecurringPaid = useCallback(
    (item: RecurringRef, month: Date) => hasPostingInMonth(transactions, item, month),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions]
  )
  const recurringPaymentIn = useCallback(
    (item: RecurringRef, month: Date) => postingInMonth(transactions, item, month),
    [transactions]
  )

  const toggleBillPaid = async (itemId: string, isPaid: boolean, date: Date) => {
    const item = recurringItems.find(r => r.id === itemId)
    if (!item || !householdId) return

    if (isPaid) {
      const { error } = await supabase.from('transactions').insert({
        household_id: householdId,
        description: item.name,
        amount: Number(item.amount) || 0,
        type: 'expense',
        date: format(date, 'yyyy-MM-dd'),
        category: item.category,
        category_id: item.category_id ?? categoryIdByName(item.category),
        payment_method: item.payment_method,
        account_id: item.account_id,
        created_by_user_id: user?.id ?? null,
        source: 'recurring',
        recurring_item_id: item.id,
      })
      if (error) {
        showToast(ERRO_SALVAR, 'error')
        return
      }
    } else {
      // Só desfaz o que foi marcado no app; o que veio do banco nunca é apagado por aqui
      const target = transactions.find(
        t =>
          isInMonth(t.date, date) &&
          t.source === 'recurring' &&
          (t.recurring_item_id === item.id ||
            (!t.recurring_item_id && t.description.trim().toLowerCase() === item.name.trim().toLowerCase()))
      )
      if (!target) {
        showToast('Esse pagamento veio do banco. Para desfazer, edite o lançamento no Extrato.', 'error')
        return
      }
      {
        const { error } = await supabase.from('transactions').delete().eq('id', target.id)
        if (error) {
          showToast(ERRO_EXCLUIR, 'error')
          return
        }
      }
    }
    await refreshData()
  }

  // ---------------------------------------------------------------------
  // Categorias
  // ---------------------------------------------------------------------
  const upsertCategory: FinanceDataContextType['upsertCategory'] = async cat => {
    if (!householdId) return false
    const payload = {
      name: cat.name,
      icon: cat.icon ?? null,
      budget_limit: Number(cat.budget_limit) || 0,
      type: cat.type || 'expense',
      ...(cat.is_archived !== undefined ? { is_archived: cat.is_archived } : {}),
    }
    const res = cat.id
      ? await supabase.from('categories').update(payload).eq('id', cat.id)
      : await supabase.from('categories').insert({ ...payload, household_id: householdId })
    if (res.error) {
      showToast(ERRO_SALVAR, 'error')
      return false
    }
    await refreshData()
    return true
  }

  const deleteCategory = async (id: string) => {
    const { error } = await supabase.from('categories').delete().eq('id', id)
    if (error) {
      showToast(ERRO_EXCLUIR, 'error')
      return false
    }
    await refreshData()
    return true
  }

  // ---------------------------------------------------------------------
  // Lançamentos
  // ---------------------------------------------------------------------
  const deleteTransaction: FinanceDataContextType['deleteTransaction'] = async (
    id,
    groupId,
    scope = 'single',
    currentInstallmentIndex
  ) => {
    let query = supabase.from('transactions').delete()
    if (groupId && scope === 'all') {
      query = query.eq('installment_group_id', groupId)
    } else if (groupId && scope === 'future' && currentInstallmentIndex) {
      query = query.eq('installment_group_id', groupId).gte('installment_current', currentInstallmentIndex)
    } else {
      query = query.eq('id', id)
    }
    if (householdId) query = query.eq('household_id', householdId)

    const { error } = await query
    if (error) {
      showToast(ERRO_EXCLUIR, 'error')
      return false
    }
    await refreshData()
    return true
  }

  // ---------------------------------------------------------------------
  // Recorrentes (contas fixas e assinaturas) — gravam em recurring_items
  // ---------------------------------------------------------------------
  const saveRecurring = async (id: string | undefined, payload: Partial<RecurringItem>) => {
    if (!householdId) return false
    const res = id
      ? await supabase.from('recurring_items').update(payload).eq('id', id)
      : await supabase
          .from('recurring_items')
          .insert({ ...payload, household_id: householdId, created_by_user_id: user?.id ?? null })
    if (res.error) {
      console.error('Erro ao salvar recorrente:', res.error)
      showToast(ERRO_SALVAR, 'error')
      return false
    }
    await refreshData()
    return true
  }

  const deleteRecurring = async (id: string) => {
    const { error } = await supabase.from('recurring_items').delete().eq('id', id)
    if (error) {
      showToast(ERRO_EXCLUIR, 'error')
      return false
    }
    await refreshData()
    return true
  }

  const upsertFixedBill: FinanceDataContextType['upsertFixedBill'] = bill =>
    saveRecurring(bill.id, {
      kind: 'bill',
      name: bill.name,
      amount: Number(bill.amount) || 0,
      day: Number(bill.due_day) || 1,
      category: bill.category ?? null,
      category_id: categoryIdByName(bill.category),
    })

  const upsertSubscription: FinanceDataContextType['upsertSubscription'] = sub =>
    saveRecurring(sub.id, {
      kind: 'subscription',
      name: sub.name,
      amount: Number(sub.amount) || 0,
      day: Number(sub.billing_day) || 1,
      category: sub.category ?? null,
      category_id: categoryIdByName(sub.category),
      icon: sub.icon || '💳',
      is_active: sub.is_active ?? true,
      auto_post: true,
      payment_method: 'Crédito',
    })

  const upsertRecurring: FinanceDataContextType['upsertRecurring'] = item =>
    saveRecurring(item.id, {
      kind: item.kind,
      name: item.name,
      amount: Number(item.amount) || 0,
      day: Math.min(31, Math.max(1, Number(item.day) || 1)),
      category_id: item.category_id ?? null,
      category: item.category_id ? categories.find(c => c.id === item.category_id)?.name ?? null : item.category ?? null,
      icon: item.icon || (item.kind === 'subscription' ? '💳' : '🧾'),
      is_active: item.is_active ?? true,
      // Com os bancos conectados, nada é lançado sozinho por padrão: o pagamento chega pelo banco.
      // Ligar só para o que é pago fora das contas conectadas.
      auto_post: item.auto_post ?? false,
      payment_method: item.payment_method ?? (item.kind === 'subscription' ? 'Crédito' : null),
    })

  const upsertAccount: FinanceDataContextType['upsertAccount'] = async acc => {
    if (!householdId) return false
    const isCard = acc.type === 'credit_card'
    const payload = {
      name: acc.name,
      type: acc.type,
      institution: acc.institution ?? null,
      color: acc.color ?? null,
      icon: acc.icon ?? null,
      owner_user_id: acc.owner_user_id ?? user?.id ?? null,
      initial_balance: isCard ? 0 : Number(acc.initial_balance) || 0,
      credit_limit: isCard ? Number(acc.credit_limit) || null : null,
      closing_day: isCard ? acc.closing_day ?? null : null,
      due_day: isCard ? acc.due_day ?? null : null,
      is_archived: acc.is_archived ?? false,
    }
    const res = acc.id
      ? await supabase.from('accounts').update(payload).eq('id', acc.id)
      : await supabase.from('accounts').insert({ ...payload, household_id: householdId })
    if (res.error) {
      console.error('Erro ao salvar conta:', res.error)
      showToast(ERRO_SALVAR, 'error')
      return false
    }
    await refreshData()
    return true
  }

  const upsertRule: FinanceDataContextType['upsertRule'] = async rule => {
    if (!householdId) return false
    const payload = { pattern: rule.pattern.trim(), category_id: rule.category_id, priority: rule.priority ?? 0 }
    const res = rule.id
      ? await supabase.from('category_rules').update(payload).eq('id', rule.id)
      : await supabase.from('category_rules').insert({ ...payload, household_id: householdId })
    if (res.error) {
      showToast(ERRO_SALVAR, 'error')
      return false
    }
    await refreshData()
    return true
  }

  const deleteRule = async (id: string) => {
    const { error } = await supabase.from('category_rules').delete().eq('id', id)
    if (error) {
      showToast(ERRO_EXCLUIR, 'error')
      return false
    }
    await refreshData()
    return true
  }

  // ---------------------------------------------------------------------
  // Open Finance (Meu Pluggy) — as chaves ficam só nos segredos do Supabase
  // ---------------------------------------------------------------------
  const callPluggy: FinanceDataContextType['callPluggy'] = async (action, payload = {}) => {
    const { data, error } = await supabase.functions.invoke('pluggy-sync', { body: { action, ...payload } })
    if (error) {
      // Erro da função vem no corpo da resposta, quando houver
      let msg = 'Não foi possível falar com o serviço do Open Finance.'
      try {
        const ctx = (error as { context?: Response }).context
        const body = ctx ? await ctx.json() : null
        if (body?.error) msg = body.error
      } catch {
        /* mantém a mensagem padrão */
      }
      return { ok: false, error: msg }
    }
    if (action !== 'status') await refreshData()
    return (data ?? {}) as PluggyResult
  }

  const reviewImports: FinanceDataContextType['reviewImports'] = async (ids, changes) => {
    if (!ids.length) return true
    const payload: Partial<Transaction> = { ...changes }
    if (payload.category_id) payload.category = categories.find(c => c.id === payload.category_id)?.name ?? payload.category
    const { error } = await supabase
      .from('transactions')
      .update(payload)
      .in('id', ids)
      .eq('status', 'pending_review')
    if (error) {
      showToast(ERRO_SALVAR, 'error')
      return false
    }

    // Compra parcelada confirmada (ex.: "1/10" vinda do cartão): cria as parcelas seguintes
    if (changes.status === 'confirmed') {
      let created = 0
      for (const t of allTransactions.filter(t => ids.includes(t.id) && t.status === 'pending_review')) {
        const confirmed = { ...t, ...payload } as Transaction
        const groupId = t.installment_group_id ?? crypto.randomUUID()
        const rows = nextInstallments(confirmed, groupId)
        if (!rows.length) continue
        const ins = await supabase.from('transactions').insert(rows)
        if (ins.error) {
          console.error('Erro ao criar parcelas seguintes:', ins.error)
          showToast(`Confirmado, mas não consegui criar as próximas parcelas de “${t.description}”.`, 'error')
          continue
        }
        await supabase.from('transactions').update({ installment_group_id: groupId }).eq('id', t.id)
        created += rows.length
      }
      if (created) showToast(`${created} parcela${created > 1 ? 's' : ''} futura${created > 1 ? 's' : ''} criada${created > 1 ? 's' : ''} nos próximos meses`, 'success')
    }

    await refreshData()
    return true
  }

  const toggleSubscriptionActive = async (id: string, isActive: boolean) => {
    const { error } = await supabase.from('recurring_items').update({ is_active: isActive }).eq('id', id)
    if (error) {
      showToast(ERRO_SALVAR, 'error')
      return false
    }
    await refreshData()
    return true
  }

  const fixedBills = useMemo<FixedBillView[]>(
    () =>
      recurringItems
        .filter(r => r.kind === 'bill')
        .map(r => ({ id: r.id, name: r.name, amount: Number(r.amount), due_day: r.day, category: r.category })),
    [recurringItems]
  )

  const subscriptions = useMemo<SubscriptionView[]>(
    () =>
      recurringItems
        .filter(r => r.kind === 'subscription')
        .map(r => ({
          id: r.id,
          name: r.name,
          amount: Number(r.amount),
          billing_day: r.day,
          category: r.category,
          icon: r.icon,
          is_active: r.is_active,
        })),
    [recurringItems]
  )

  return (
    <FinanceDataContext.Provider
      value={{
        transactions,
        pendingImports,
        ignoredImports,
        balanceTransactions,
        bankConnections,
        categories,
        recurringItems,
        accounts,
        categoryRules,
        fixedBills,
        subscriptions,
        loading,
        isSyncing,
        refreshData,
        isRecurringPaid,
        recurringPaymentIn,
        toggleBillPaid,
        upsertCategory,
        deleteCategory,
        deleteTransaction,
        upsertFixedBill,
        deleteFixedBill: deleteRecurring,
        upsertSubscription,
        deleteSubscription: deleteRecurring,
        toggleSubscriptionActive,
        upsertRecurring,
        deleteRecurring,
        upsertAccount,
        upsertRule,
        deleteRule,
        callPluggy,
        reviewImports,
      }}
    >
      {children}
    </FinanceDataContext.Provider>
  )
}

export function useFinanceDataContext() {
  const ctx = useContext(FinanceDataContext)
  if (!ctx) throw new Error('useFinanceData precisa estar dentro de <FinanceDataProvider>')
  return ctx
}
