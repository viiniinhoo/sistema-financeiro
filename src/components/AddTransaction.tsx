import { useMemo, useState } from 'react'
import { Calendar, Minus, Plus, Trash2, Layers } from 'lucide-react'
import { createTransactionWithInstallments, updateInstallmentGroup } from '../lib/transactionLogic'
import { useAuth } from '../contexts/AuthContext'
import { useFinanceData } from '../hooks/useFinanceData'
import { useUI } from '../contexts/UIContext'
import { useProfile } from '../contexts/ProfileContext'
import { useToast } from '../contexts/ToastContext'
import { formatBRL, parseAmount, parseTxDate, splitInstallments } from '../lib/finance'
import { invoiceDueFor } from '../lib/accounts'
import { format } from 'date-fns'
import { Button, Segmented, Sheet } from './ui'
import { cx, inputClass } from './ui/styles'
import type { Transaction, TransactionType } from '../types/finance'

type Scope = 'single' | 'future' | 'all'

const PAYMENT_METHODS = ['Pix', 'Débito', 'Crédito'] as const

export function AddTransaction({ onClose, editingTransaction }: { onClose: () => void; editingTransaction?: Transaction | null }) {
  const { addType } = useUI()
  const { user, householdId } = useAuth()
  const { profile } = useProfile()
  const { showToast } = useToast()
  const { refreshData, categories, deleteTransaction, accounts, categoryRules } = useFinanceData()
  const editing = editingTransaction ?? null

  const [type, setType] = useState<TransactionType>(editing?.type || addType || 'expense')
  const [amount, setAmount] = useState(editing ? String(editing.amount).replace('.', ',') : '')
  const [description, setDescription] = useState(editing?.description || '')
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [date, setDate] = useState(editing?.date?.slice(0, 10) || new Date().toLocaleDateString('sv-SE'))
  const [installments, setInstallments] = useState(1)
  const defaultAccount = accounts.find(a => a.id === profile?.default_account_id && !a.is_archived) ?? null
  // Se a conta padrão for um cartão, o pagamento já vem como Crédito
  const [paymentMethod, setPaymentMethod] = useState<string>(
    editing?.payment_method ||
      (defaultAccount?.type === 'credit_card' ? 'Crédito' : profile?.default_payment_method) ||
      'Pix'
  )
  const activeAccounts = accounts.filter(a => !a.is_archived || a.id === editing?.account_id)
  const [chosenAccountId, setAccountId] = useState<string | null>(() =>
    editing ? editing.account_id : defaultAccount?.id ?? null
  )
  // Receita e investimento não entram em cartão de crédito: nesses casos o cartão padrão é ignorado
  const chosenIsCard = accounts.find(a => a.id === chosenAccountId)?.type === 'credit_card'
  const accountId = chosenIsCard && type !== 'expense' && editing?.account_id !== chosenAccountId ? null : chosenAccountId
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [confirm, setConfirm] = useState<null | 'delete' | 'editScope'>(null)

  const typeCategories = useMemo(
    () => categories.filter(c => c.type === type && !c.is_archived),
    [categories, type]
  )

  // Categoria em uso: a escolhida, se for do tipo atual; senão a do lançamento editado; senão a primeira
  const editingMatch =
    editing && type === editing.type
      ? categories.find(c => c.id === editing.category_id || c.name === editing.category)?.id ?? null
      : null
  // Regra automática: "descrição contém X → categoria Y" (só ao criar e se ninguém escolheu à mão)
  const ruleMatch = useMemo(() => {
    if (editing || description.trim().length < 2) return null
    const d = description.toLowerCase()
    const rule = categoryRules.find(
      r => r.pattern && d.includes(r.pattern.toLowerCase()) && typeCategories.some(c => c.id === r.category_id)
    )
    return rule?.category_id ?? null
  }, [editing, description, categoryRules, typeCategories])
  const selectedCategoryId =
    categoryId && categories.some(c => c.id === categoryId && c.type === type)
      ? categoryId
      : editingMatch ?? ruleMatch ?? typeCategories[0]?.id ?? null
  const suggested = !categoryId && !editing && ruleMatch !== null

  const selectedAccount = activeAccounts.find(a => a.id === accountId) ?? null
  const chooseAccount = (id: string | null) => {
    setAccountId(id)
    const acc = accounts.find(a => a.id === id)
    if (acc?.type === 'credit_card') setPaymentMethod('Crédito')
    else if (acc && paymentMethod === 'Crédito') setPaymentMethod('Débito')
  }

  const value = parseAmount(amount)
  const parcels = type === 'expense' && !editing && installments > 1 ? splitInstallments(value, installments) : null

  const handleSubmit = async () => {
    if (!value || !description.trim()) {
      showToast('Preencha o valor e a descrição.', 'error')
      return
    }
    if (!householdId) return
    if (editing?.installment_group_id) {
      setConfirm('editScope')
      return
    }
    await save('single')
  }

  const save = async (scope: Scope) => {
    setConfirm(null)
    setIsSubmitting(true)
    const category = categories.find(c => c.id === selectedCategoryId)
    try {
      if (editing) {
        const res = await updateInstallmentGroup(
          editing.id,
          editing.installment_group_id,
          householdId!,
          {
            description: description.trim(),
            amount: value,
            date,
            category_id: category?.id ?? null,
            category: category?.name ?? null,
            type,
            payment_method: type === 'expense' ? paymentMethod : null,
            account_id: accountId,
          },
          scope,
          editing.installment_current || 1
        )
        if (res.error) throw res.error
      } else {
        const res = await createTransactionWithInstallments({
          householdId: householdId!,
          categoryId: category?.id ?? null,
          description: description.trim(),
          amount: value,
          date,
          type,
          installmentTotal: type === 'expense' ? installments : 1,
          paymentMethod: type === 'expense' ? paymentMethod : undefined,
          createdBy: profile?.display_name || user?.user_metadata?.full_name || user?.email || 'Anônimo',
          createdByUserId: user?.id ?? null,
          categoryName: category?.name ?? null,
          accountId,
        })
        if (res.error) throw res.error
      }
      await refreshData()
      showToast(editing ? 'Lançamento atualizado' : 'Lançamento adicionado', 'success')
      onClose()
    } catch (error) {
      console.error('Erro ao salvar lançamento:', error)
      showToast('Não foi possível salvar. Verifique a conexão e tente de novo.', 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  const remove = async (scope: Scope) => {
    if (!editing) return
    setConfirm(null)
    setIsSubmitting(true)
    const ok = await deleteTransaction(editing.id, editing.installment_group_id, scope, editing.installment_current ?? undefined)
    setIsSubmitting(false)
    if (ok) {
      showToast('Lançamento excluído', 'success')
      onClose()
    }
  }

  const typeLabel = type === 'expense' ? 'gasto' : type === 'income' ? 'receita' : 'investimento'

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title={editing ? 'Editar lançamento' : 'Novo lançamento'}
        footer={
          <div className="flex gap-2">
            {editing && (
              <button
                type="button"
                aria-label="Excluir lançamento"
                onClick={() => setConfirm('delete')}
                disabled={isSubmitting}
                className="w-12 h-12 shrink-0 rounded-2xl bg-expense-soft text-expense flex items-center justify-center active:scale-95"
              >
                <Trash2 size={19} />
              </button>
            )}
            <Button onClick={handleSubmit} disabled={isSubmitting}>
              {isSubmitting ? 'Salvando…' : editing ? 'Salvar alterações' : `Adicionar ${typeLabel}`}
            </Button>
          </div>
        }
      >
        <Segmented<TransactionType>
          value={type}
          onChange={setType}
          options={[
            { value: 'expense', label: 'Gasto', activeClass: 'bg-expense-soft text-expense font-semibold' },
            { value: 'income', label: 'Receita', activeClass: 'bg-income-soft text-income font-semibold' },
            { value: 'investment', label: 'Investir', activeClass: 'bg-primary-soft text-accent font-semibold' },
          ]}
        />

        {/* Valor */}
        <div className="text-center mt-5 mb-4">
          <p className="text-xs font-medium text-muted">{parcels ? 'Valor total da compra' : 'Valor'}</p>
          <div className="flex items-baseline justify-center gap-1.5 mt-1">
            <span className="text-xl font-semibold text-muted">R$</span>
            <input
              inputMode="decimal"
              placeholder="0,00"
              aria-label="Valor"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              className="num text-3xl font-semibold bg-transparent outline-none text-ink w-48 text-left placeholder:text-line"
            />
          </div>
          {parcels && value > 0 && (
            <p className="text-sm text-muted mt-1 num">
              {installments}x de {formatBRL(parcels[1] ?? parcels[0])}
              {parcels[0] !== parcels[1] && ` (1ª ${formatBRL(parcels[0])})`}
            </p>
          )}
        </div>

        <input
          type="text"
          placeholder={
            type === 'expense' ? 'No que foi o gasto?' : type === 'income' ? 'De onde veio a receita?' : 'Qual investimento?'
          }
          aria-label="Descrição"
          value={description}
          onChange={e => setDescription(e.target.value)}
          className={inputClass}
        />

        {/* Categoria em grade */}
        <p className="text-xs font-medium text-muted mt-4 mb-2 ml-1">
          Categoria{suggested && <span className="text-accent"> · sugerida pelas suas regras</span>}
        </p>
        {typeCategories.length > 0 ? (
          <div className="grid grid-cols-4 gap-2">
            {typeCategories.map(c => {
              const active = c.id === selectedCategoryId
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryId(c.id)}
                  className={cx(
                    'h-[68px] rounded-2xl border flex flex-col items-center justify-center gap-1 px-1 active:scale-95 transition',
                    active ? 'border-primary bg-primary-soft' : 'border-line bg-surface'
                  )}
                >
                  <span className="text-xl leading-none">{c.icon || '📁'}</span>
                  <span className={cx('text-xs leading-tight truncate max-w-full', active ? 'text-accent font-semibold' : 'text-muted')}>
                    {c.name}
                  </span>
                </button>
              )
            })}
          </div>
        ) : (
          <p className="text-sm text-muted bg-surface-2 rounded-2xl p-3">Crie uma categoria de {typeLabel} em Orçamento.</p>
        )}

        {/* Data */}
        <label className="mt-4 flex items-center gap-3 h-12 px-4 rounded-2xl bg-surface-2">
          <Calendar size={18} className="text-muted shrink-0" />
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            aria-label="Data"
            className="bg-transparent outline-none text-[16px] text-ink w-full"
          />
        </label>

        {type === 'expense' && (
          <>
            <p className="text-xs font-medium text-muted mt-4 mb-2 ml-1">Meio de pagamento</p>
            <Segmented<string>
              value={paymentMethod}
              onChange={setPaymentMethod}
              options={PAYMENT_METHODS.map(m => ({ value: m, label: m }))}
            />
          </>
        )}

        {activeAccounts.length > 0 && (
          <>
            <p className="text-xs font-medium text-muted mt-4 mb-2 ml-1">{type === 'income' ? 'Entrou em' : 'Conta ou cartão'}</p>
            <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-5 px-5 pb-1">
              <AccountChip active={!accountId} onClick={() => chooseAccount(null)} label="Nenhuma" />
              {activeAccounts
                .filter(a => type === 'expense' || a.type !== 'credit_card' || a.id === accountId)
                .map(a => (
                  <AccountChip key={a.id} active={accountId === a.id} onClick={() => chooseAccount(a.id)} label={a.name} color={a.color} />
                ))}
            </div>
            {selectedAccount?.type === 'credit_card' && type === 'expense' && (
              <p className="text-xs text-muted mt-1.5 ml-1">
                {parcels ? '1ª parcela entra' : 'Entra'} na fatura que vence em{' '}
                <span className="font-semibold text-ink">{format(parseTxDate(invoiceDueFor(selectedAccount, date)), 'dd/MM')}</span>
              </p>
            )}
          </>
        )}

        {type === 'expense' && !editing && (
          <div className="mt-4 flex items-center justify-between gap-3 p-3 pl-4 rounded-2xl bg-surface-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">Parcelar</p>
              <p className="text-xs text-muted">Divide o total em parcelas mensais</p>
            </div>
            <div className="flex items-center gap-1 bg-surface rounded-xl p-1 border border-line">
              <button
                type="button"
                aria-label="Menos parcelas"
                onClick={() => setInstallments(n => Math.max(1, n - 1))}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-accent active:scale-90"
              >
                <Minus size={16} strokeWidth={2.5} />
              </button>
              <input
                inputMode="numeric"
                aria-label="Número de parcelas"
                value={installments}
                onFocus={e => e.target.select()}
                onChange={e => setInstallments(Math.max(1, Math.min(48, parseInt(e.target.value) || 1)))}
                className="num w-9 text-center text-[16px] font-semibold text-ink bg-transparent outline-none"
              />
              <button
                type="button"
                aria-label="Mais parcelas"
                onClick={() => setInstallments(n => Math.min(48, n + 1))}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-accent active:scale-90"
              >
                <Plus size={16} strokeWidth={2.5} />
              </button>
            </div>
          </div>
        )}
      </Sheet>

      {/* Confirmação de excluir / escolher escopo de parcelados */}
      <Sheet open={confirm !== null} onClose={() => setConfirm(null)}>
        <div className="pt-3 text-center">
          <div
            className={cx(
              'mx-auto mb-3 w-12 h-12 rounded-2xl flex items-center justify-center',
              confirm === 'delete' ? 'bg-expense-soft text-expense' : 'bg-primary-soft text-accent'
            )}
          >
            {confirm === 'delete' ? <Trash2 size={22} /> : <Layers size={22} />}
          </div>
          <p className="text-lg font-semibold text-ink">
            {confirm === 'delete'
              ? editing?.installment_group_id
                ? 'Excluir compra parcelada'
                : 'Excluir lançamento'
              : 'Editar compra parcelada'}
          </p>
          <p className="text-sm text-muted mt-1.5">
            {editing?.installment_group_id ? 'Esta compra tem outras parcelas. Onde aplicar?' : 'Esta ação não pode ser desfeita.'}
          </p>
          <div className="mt-5 space-y-2">
            {editing?.installment_group_id ? (
              <>
                <Button variant="secondary" onClick={() => (confirm === 'delete' ? remove('single') : save('single'))}>
                  Só esta parcela
                </Button>
                <Button
                  variant={confirm === 'delete' ? 'danger' : 'primary'}
                  onClick={() => (confirm === 'delete' ? remove('future') : save('future'))}
                >
                  Esta e as próximas
                </Button>
                <Button variant="secondary" onClick={() => (confirm === 'delete' ? remove('all') : save('all'))}>
                  Todas as parcelas
                </Button>
              </>
            ) : (
              <Button variant="danger" onClick={() => remove('single')}>
                Excluir lançamento
              </Button>
            )}
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      </Sheet>
    </>
  )
}

function AccountChip({ active, onClick, label, color }: { active: boolean; onClick: () => void; label: string; color?: string | null }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'h-9 px-3 rounded-full text-sm whitespace-nowrap border flex items-center gap-1.5 shrink-0 transition active:scale-95',
        active ? 'border-primary bg-primary-soft text-accent font-semibold' : 'border-line bg-surface text-muted'
      )}
    >
      {color && <span className="w-2.5 h-2.5 rounded-full" style={{ background: color }} />}
      {label}
    </button>
  )
}
