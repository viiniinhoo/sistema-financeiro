import { useMemo, useState } from 'react'
import { Check, Plus, Repeat, Trash2 } from 'lucide-react'
import { getDate, getDaysInMonth, isSameMonth } from 'date-fns'
import { useFinanceData } from '../hooks/useFinanceData'
import { useUI } from '../contexts/UIContext'
import { useToast } from '../contexts/ToastContext'
import { dateForDayInMonth, parseAmount, parseTxDate } from '../lib/finance'
import { Amount, Button, Card, ConfirmSheet, EmptyState, EyeToggle, Field, MonthSwitcher, Page, ProgressBar, Segmented, Sheet, Switch, TopBar } from '../components/ui'
import { cx, inputClass } from '../components/ui/styles'
import type { RecurringItem, RecurringKind } from '../types/finance'

type Filter = 'all' | RecurringKind
type FormState = Partial<RecurringItem> & { amountText: string; dayText: string }

const ICONS = ['🏠', '💡', '💧', '🔥', '📶', '📱', '🚗', '🏥', '🎓', '🛡️', '🎬', '🎵', '📺', '☁️', '🎮', '💳']

export function Recurring() {
  const { recurringItems, categories, isRecurringPaid, recurringPaymentIn, toggleBillPaid, upsertRecurring, deleteRecurring } = useFinanceData()
  const { month, setMonth } = useUI()
  const { showToast } = useToast()
  const [filter, setFilter] = useState<Filter>('all')
  const [day, setDay] = useState<number | null>(null)
  const [form, setForm] = useState<FormState | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [undo, setUndo] = useState<RecurringItem | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const daysInMonth = getDaysInMonth(month)
  const today = isSameMonth(month, new Date()) ? getDate(new Date()) : 0
  const effectiveDay = (r: RecurringItem) => Math.min(r.day, daysInMonth)

  const items = useMemo(
    () =>
      recurringItems
        .map(r => ({ r, paid: isRecurringPaid(r, month) }))
        .sort((a, b) => a.r.day - b.r.day || a.r.name.localeCompare(b.r.name)),
    [recurringItems, isRecurringPaid, month]
  )
  const activeItems = items.filter(x => x.r.is_active)
  const total = activeItems.reduce((s, x) => s + Number(x.r.amount), 0)
  const paidTotal = activeItems.filter(x => x.paid).reduce((s, x) => s + Number(x.r.amount), 0)

  const dueDays = useMemo(() => {
    const map = new Map<number, { paid: number; open: number }>()
    for (const { r, paid } of activeItems) {
      const d = effectiveDay(r)
      const cur = map.get(d) ?? { paid: 0, open: 0 }
      if (paid) cur.paid++
      else cur.open++
      map.set(d, cur)
    }
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeItems, daysInMonth])

  const visible = activeItems.filter(x => (filter === 'all' || x.r.kind === filter) && (day === null || effectiveDay(x.r) === day))
  const paused = items.filter(x => !x.r.is_active && (filter === 'all' || x.r.kind === filter))

  const pay = async (r: RecurringItem) => {
    setBusy(r.id)
    await toggleBillPaid(r.id, true, parseTxDate(dateForDayInMonth(month, r.day)))
    setBusy(null)
    showToast(`${r.name} marcado como pago`, 'success')
  }

  const unpay = async () => {
    if (!undo) return
    const r = undo
    setUndo(null)
    setBusy(r.id)
    await toggleBillPaid(r.id, false, month)
    setBusy(null)
  }

  const openForm = (r?: RecurringItem) =>
    setForm(
      r
        ? { ...r, amountText: String(r.amount).replace('.', ','), dayText: String(r.day) }
        : { kind: filter === 'subscription' ? 'subscription' : 'bill', is_active: true, icon: null, amountText: '', dayText: day ? String(day) : '' }
    )

  const save = async () => {
    if (!form) return
    const amount = parseAmount(form.amountText)
    const d = parseInt(form.dayText)
    if (!form.name?.trim() || !amount || !d || d < 1 || d > 31) {
      showToast('Preencha nome, valor e um dia entre 1 e 31.', 'error')
      return
    }
    const ok = await upsertRecurring({
      ...form,
      kind: form.kind || 'bill',
      name: form.name.trim(),
      amount,
      day: d,
      auto_post: form.auto_post ?? false,
    })
    if (ok) {
      showToast(form.id ? 'Recorrente atualizado' : 'Recorrente criado', 'success')
      setForm(null)
    }
  }

  const expenseCats = categories.filter(c => c.type === 'expense' && !c.is_archived)

  return (
    <>
      <TopBar
        title="Recorrentes"
        right={
          <>
            <MonthSwitcher value={month} onChange={d => { setMonth(d); setDay(null) }} />
            <EyeToggle />
          </>
        }
      />
      <Page>
        <div className="md:grid md:grid-cols-[1fr_1.2fr] md:gap-6 md:items-start">
          <div>
            {/* Resumo do mês */}
            <Card className="p-4 mb-4">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-xs text-muted">Comprometido no mês</p>
                  <Amount value={total} className="block text-2xl font-semibold text-ink" />
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted">Falta pagar</p>
                  <Amount value={total - paidTotal} className={cx('block text-base font-semibold', total - paidTotal > 0 ? 'text-ink' : 'text-income')} />
                </div>
              </div>
              <div className="mt-3">
                <ProgressBar value={paidTotal} max={total} />
              </div>
              <p className="text-xs text-muted mt-1.5">
                {activeItems.filter(x => x.paid).length} de {activeItems.length} pagos
              </p>
            </Card>

            {/* Dias do mês com vencimentos */}
            <div className="flex gap-1.5 overflow-x-auto scrollbar-hide -mx-4 px-4 md:mx-0 md:px-0 pb-1 mb-4 md:flex-wrap">
              {Array.from({ length: daysInMonth }, (_, i) => i + 1).map(d => {
                const info = dueDays.get(d)
                const selected = day === d
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDay(selected ? null : d)}
                    className={cx(
                      'shrink-0 w-10 h-12 rounded-xl flex flex-col items-center justify-center gap-1 border transition',
                      selected ? 'bg-primary border-primary text-white' : d === today ? 'border-primary bg-surface text-ink' : 'border-line bg-surface text-ink',
                      !info && !selected && 'opacity-50'
                    )}
                  >
                    <span className="text-sm font-semibold num">{d}</span>
                    <span className="flex gap-0.5 h-1.5">
                      {info?.open ? <span className={cx('w-1.5 h-1.5 rounded-full', selected ? 'bg-white' : d < today ? 'bg-warn' : 'bg-primary')} /> : null}
                      {info?.paid ? <span className={cx('w-1.5 h-1.5 rounded-full', selected ? 'bg-white/60' : 'bg-income')} /> : null}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <Segmented<Filter>
              value={filter}
              onChange={setFilter}
              className="mb-3"
              options={[
                { value: 'all', label: 'Todos' },
                { value: 'bill', label: 'Contas' },
                { value: 'subscription', label: 'Assinaturas' },
              ]}
            />

            {day !== null && (
              <button type="button" onClick={() => setDay(null)} className="text-sm text-accent font-medium mb-2 px-1">
                Dia {day} · mostrar todos
              </button>
            )}

            {visible.length === 0 ? (
              <Card>
                <EmptyState icon={<Repeat size={22} />} title="Nada por aqui" text="Cadastre aluguel, luz, internet, streaming…" />
              </Card>
            ) : (
              <Card className="px-4 divide-y divide-line">
                {visible.map(({ r, paid }) => {
                  const late = !paid && today > 0 && effectiveDay(r) < today
                  const isSub = r.kind === 'subscription'
                  return (
                    <div key={r.id} className="flex items-center gap-3 py-3">
                      <button type="button" onClick={() => openForm(r)} className="flex items-center gap-3 flex-1 min-w-0 text-left active:opacity-60">
                        <div className="w-10 h-10 rounded-xl bg-surface-2 flex items-center justify-center text-lg shrink-0">
                          {r.icon || (isSub ? '💳' : '🧾')}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-base font-medium text-ink truncate">{r.name}</p>
                          <p className={cx('text-xs truncate', late ? 'text-warn font-semibold' : 'text-muted')}>
                            Dia {r.day} · {isSub ? 'Assinatura' : 'Conta fixa'}
                            {late ? ' · atrasada' : ''}
                          </p>
                        </div>
                        <Amount value={Number(r.amount)} className="text-base font-semibold text-ink" />
                      </button>
                      {paid && recurringPaymentIn(r, month)?.source !== 'recurring' ? (
                        // Pago pelo banco (ou lançado à mão): não dá para desfazer daqui
                        <span
                          className="w-9 h-9 rounded-full bg-income-soft text-income flex items-center justify-center shrink-0"
                          title={recurringPaymentIn(r, month)?.source === 'open_finance' ? 'Pago: veio do banco' : 'Pago: já está no extrato'}
                        >
                          <Check size={18} strokeWidth={2.6} />
                        </span>
                      ) : paid ? (
                        <button
                          type="button"
                          aria-label={`Desfazer pagamento de ${r.name}`}
                          disabled={busy === r.id}
                          onClick={() => setUndo(r)}
                          className="w-9 h-9 rounded-full bg-income-soft text-income flex items-center justify-center shrink-0 active:scale-90"
                        >
                          <Check size={18} strokeWidth={2.6} />
                        </button>
                      ) : r.auto_post ? (
                        <span className="w-9 text-center text-xs text-muted shrink-0" title="Lançada automaticamente no dia">
                          auto
                        </span>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Marcar ${r.name} como pago`}
                          disabled={busy === r.id}
                          onClick={() => pay(r)}
                          className={cx(
                            'w-9 h-9 rounded-full border-2 flex items-center justify-center shrink-0 active:scale-90',
                            late ? 'border-warn text-warn' : 'border-line text-muted'
                          )}
                        >
                          <Check size={16} />
                        </button>
                      )}
                    </div>
                  )
                })}
              </Card>
            )}

            <Button variant="secondary" className="mt-4" onClick={() => openForm()}>
              <Plus size={18} /> Novo recorrente
            </Button>

            {paused.length > 0 && (
              <div className="mt-6">
                <p className="text-sm font-semibold text-muted mb-2 px-1">Pausados</p>
                <Card className="px-4 divide-y divide-line">
                  {paused.map(({ r }) => (
                    <button key={r.id} type="button" onClick={() => openForm(r)} className="w-full flex items-center gap-3 py-2.5 text-left">
                      <span className="text-lg opacity-60">{r.icon || '💳'}</span>
                      <span className="flex-1 text-base text-muted truncate">{r.name}</span>
                      <Amount value={Number(r.amount)} className="text-sm text-muted" />
                    </button>
                  ))}
                </Card>
              </div>
            )}
          </div>
        </div>
      </Page>

      {/* Criar / editar */}
      <Sheet
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Editar recorrente' : 'Novo recorrente'}
        footer={
          <div className="flex gap-2">
            {form?.id && (
              <button
                type="button"
                aria-label="Excluir recorrente"
                onClick={() => setConfirmDelete(true)}
                className="w-12 h-12 shrink-0 rounded-2xl bg-expense-soft text-expense flex items-center justify-center active:scale-95"
              >
                <Trash2 size={19} />
              </button>
            )}
            <Button onClick={save}>{form?.id ? 'Salvar' : 'Criar'}</Button>
          </div>
        }
      >
        {form && (
          <div className="space-y-4">
            <Segmented<RecurringKind>
              value={form.kind || 'bill'}
              onChange={k => setForm({ ...form, kind: k })}
              options={[
                { value: 'bill', label: 'Conta fixa' },
                { value: 'subscription', label: 'Assinatura' },
              ]}
            />
            <p className="text-xs text-muted -mt-2 px-1">
              {form.kind === 'subscription'
                ? 'Entra sozinha no extrato no dia da cobrança.'
                : 'Você marca como paga quando pagar; aí ela entra no extrato.'}
            </p>
            <Field label="Nome">
              <input className={inputClass} value={form.name ?? ''} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Ex.: Internet" />
            </Field>
            <div className="grid grid-cols-[1fr_96px] gap-2">
              <Field label="Valor">
                <input className={inputClass} inputMode="decimal" placeholder="0,00" value={form.amountText} onChange={e => setForm({ ...form, amountText: e.target.value })} />
              </Field>
              <Field label="Dia">
                <input className={inputClass} inputMode="numeric" placeholder="10" value={form.dayText} onChange={e => setForm({ ...form, dayText: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
              </Field>
            </div>
            <Field label="Categoria">
              <select
                className={cx(inputClass, 'appearance-none')}
                value={form.category_id ?? ''}
                onChange={e => setForm({ ...form, category_id: e.target.value || null })}
              >
                <option value="">{form.category && !form.category_id ? form.category : 'Sem categoria'}</option>
                {expenseCats.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <div>
              <span className="block text-xs font-medium text-muted mb-1.5 ml-1">Ícone</span>
              <div className="grid grid-cols-8 gap-1.5">
                {ICONS.map(i => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setForm({ ...form, icon: i })}
                    className={cx('h-10 rounded-xl text-lg flex items-center justify-center', form.icon === i ? 'bg-primary-soft ring-2 ring-primary' : 'bg-surface-2')}
                  >
                    {i}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center justify-between gap-3 p-3 pl-4 rounded-2xl bg-surface-2">
              <span>
                <span className="block text-sm font-semibold text-ink">Lançar sozinho todo mês</span>
                <span className="block text-xs text-muted">
                  Só para o que é pago fora dos bancos conectados. Pago por conta ou cartão conectado já chega pelo banco.
                </span>
              </span>
              <Switch checked={form.auto_post ?? false} onChange={v => setForm({ ...form, auto_post: v })} />
            </label>
            {form.id && (
              <label className="flex items-center justify-between gap-3 p-3 pl-4 rounded-2xl bg-surface-2">
                <span>
                  <span className="block text-sm font-semibold text-ink">Ativo</span>
                  <span className="block text-xs text-muted">Pausado não aparece nos vencimentos</span>
                </span>
                <Switch checked={form.is_active ?? true} onChange={v => setForm({ ...form, is_active: v })} />
              </label>
            )}
          </div>
        )}
      </Sheet>

      <ConfirmSheet
        open={confirmDelete}
        title="Excluir recorrente?"
        text="Os pagamentos já lançados continuam no extrato."
        confirmLabel="Excluir"
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setConfirmDelete(false)
          if (form?.id && (await deleteRecurring(form.id))) {
            showToast('Recorrente excluído', 'success')
            setForm(null)
          }
        }}
      />

      <ConfirmSheet
        open={!!undo}
        title="Desfazer pagamento?"
        text={undo ? `O lançamento de ${undo.name} deste mês será removido do extrato.` : ''}
        confirmLabel="Desfazer"
        onClose={() => setUndo(null)}
        onConfirm={unpay}
      />
    </>
  )
}
