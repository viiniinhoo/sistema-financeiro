// Tipos das tabelas do Supabase (estrutura confirmada em 06/12/2026, após a Fase 1)

export type TransactionType = 'income' | 'expense' | 'investment'
export type TransactionSource = 'manual' | 'recurring' | 'import' | 'open_finance'
export type TransactionStatus = 'confirmed' | 'pending_review' | 'ignored'
export type PaymentMethod = 'Pix' | 'Débito' | 'Crédito'

export interface Transaction {
  id: string
  description: string
  amount: number
  type: TransactionType
  date: string // yyyy-MM-dd
  category: string | null
  category_id: string | null
  household_id: string
  created_by: string | null
  created_by_user_id: string | null
  is_recurring: boolean | null
  recurrence_rule: string | null
  installment_total: number | null
  installment_current: number | null
  installment_group_id: string | null
  paid: boolean | null
  payment_method: string | null
  account_id: string | null
  source: TransactionSource
  external_id: string | null
  status: TransactionStatus
  recurring_item_id: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export interface Category {
  id: string
  name: string
  icon: string | null
  budget_limit: number
  type: TransactionType
  household_id: string
  color: string | null
  sort_order: number | null
  is_archived: boolean
  created_at: string
}

export type RecurringKind = 'bill' | 'subscription'

export interface RecurringItem {
  id: string
  household_id: string
  kind: RecurringKind
  name: string
  amount: number
  day: number
  category_id: string | null
  category: string | null
  account_id: string | null
  payment_method: string | null
  icon: string | null
  is_active: boolean
  auto_post: boolean
  created_by_user_id: string | null
  created_at: string
  updated_at: string
}

export type ThemePreference = 'light' | 'dark' | 'system'

export interface Profile {
  user_id: string
  household_id: string | null
  display_name: string | null
  avatar_emoji: string | null
  avatar_color: string | null
  theme: ThemePreference
  hide_values_default: boolean
  default_payment_method: string | null
  default_account_id: string | null
  month_start_day: number
  remind_after_days: number
  // Visão com que as telas abrem: 'all' (Nosso), 'me' (Meu) ou o id da outra pessoa; vazio = padrão de cada tela
  default_view?: string | null
  created_at: string
  updated_at: string
}

// Formatos que as telas atuais (Calendário e Assinaturas) ainda usam.
// Vêm de recurring_items; somem quando a tela "Recorrentes" (Fase 3) entrar.
export interface FixedBillView {
  id: string
  name: string
  amount: number
  due_day: number
  category: string | null
  is_paid?: boolean
}

export interface SubscriptionView {
  id: string
  name: string
  amount: number
  billing_day: number
  category: string | null
  icon: string | null
  is_active: boolean
}

export type AccountType = 'checking' | 'savings' | 'credit_card' | 'cash' | 'investment'

export interface Account {
  id: string
  household_id: string
  owner_user_id: string | null
  name: string
  type: AccountType
  institution: string | null
  color: string | null
  icon: string | null
  initial_balance: number
  credit_limit: number | null
  closing_day: number | null
  due_day: number | null
  is_archived: boolean
  external_id: string | null
  connection_id: string | null
  created_at: string
  updated_at: string
}

export interface CategoryRule {
  id: string
  household_id: string
  pattern: string
  category_id: string
  payment_method: string | null
  account_id: string | null
  priority: number
  created_at: string
}

export interface BankConnection {
  id: string
  household_id: string
  user_id: string
  provider: string
  item_id: string
  institution: string | null
  status: string | null
  last_sync_at: string | null
  import_from: string | null
  last_error: string | null
  created_at: string
  updated_at: string
}
