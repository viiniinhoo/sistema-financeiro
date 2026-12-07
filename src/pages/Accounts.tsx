import { useMemo, useState } from 'react'
import { format } from 'date-fns'
import { Archive, ArchiveRestore, Landmark, Pencil, Plus } from 'lucide-react'
import { AccountIcon } from '../components/AccountIcon'
import { OpenFinanceCard } from '../components/OpenFinanceCard'
import { useFinanceData } from '../hooks/useFinanceData'
import { usePeople } from '../hooks/usePeople'
import { useToast } from '../contexts/ToastContext'
import { AddTransaction } from '../components/AddTransaction'
import { TransactionRow } from '../components/TransactionRow'
import { ACCOUNT_TYPES, accountBalance, cardInvoices, type Invoice } from '../lib/accounts'
import { parseAmount, parseTxDate } from '../lib/finance'
import { Amount, Button, Card, EmptyState, EyeToggle, Field, Page, ProgressBar, SectionTitle, Segmented, Sheet, TopBar } from '../components/ui'
import { cx, inputClass } from '../components/ui/styles'
import type { Account, AccountType, Transaction } from '../types/finance'

const COLORS = ['#4f46e5', '#7c3aed', '#db2777', '#e11d48', '#ea580c', '#d97706', '#059669', '#0891b2', '#2563eb', '#475569']
const dm = (d: string) => format(parseTxDate(d), 'dd/MM')

type Form = Partial<Account> & { balanceText: string; limitText: string; closingText: string; dueText: string }

export function Accounts() {
  const { accounts, transactions, balanceTransactions, upsertAccount } = useFinanceData()
  const { people, defaultScope } = usePeople()
  const { showToast } = useToast()
  const [form, setForm] = useState<Form | null>(null)
  const [open, setOpen] = useState<Account | null>(null)
  const [invoiceTab, setInvoiceTab] = useState<'open' | 'closed'>('open')
  const [editingTx, setEditingTx] = useState<Transaction | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  // Visão: Nosso (tudo) / Meu / da outra pessoa. As contas "do casal" só aparecem em Nosso
  const [picked, setScope] = useState<string | null>(null)
  const scope = picked ?? defaultScope ?? 'all'

  const visible = scope === 'all' ? accounts : accounts.filter(a => a.owner_user_id === scope)
  const active = visible.filter(a => !a.is_archived)
  const archived = visible.filter(a => a.is_archived)
  const banks = active.filter(a => a.type !== 'credit_card')
  const cards = active.filter(a => a.type === 'credit_card')

  const balances = useMemo(() => new Map(accounts.map(a => [a.id, accountBalance(a, balanceTransactions)])), [accounts, balanceTransactions])
  const invoices = useMemo(
    () => new Map(accounts.filter(a => a.type === 'credit_card').map(a => [a.id, cardInvoices(a, balanceTransactions)])),
    [accounts, balanceTransactions]
  )

  const totalBanks = banks.reduce((s, a) => s + (balances.get(a.id) ?? 0), 0)
  const totalOpenInvoices = cards.reduce((s, c) => s + (invoices.get(c.id)?.open.total ?? 0), 0)
  const ownerName = (id: string | null) => people.find(p => p.userId === id)?.name

  const openForm = (a?: Account) =>
    setForm(
      a
        ? {
            ...a,
            balanceText: a.initial_balance ? String(a.initial_balance).replace('.', ',') : '',
            limitText: a.credit_limit ? String(a.credit_limit).replace('.', ',') : '',
            closingText: a.closing_day ? String(a.closing_day) : '',
            dueText: a.due_day ? String(a.due_day) : '',
          }
        : { type: 'checking', color: COLORS[0], owner_user_id: people.find(p => p.isMe)?.userId ?? null, balanceText: '', limitText: '', closingText: '', dueText: '' }
    )

  const save = async () => {
    if (!form?.name?.trim()) {
      showToast('Dê um nome para a conta.', 'error')
      return
    }
    const isCard = form.type === 'credit_card'
    const closing = parseInt(form.closingText)
    const due = parseInt(form.dueText)
    if (isCard && (!(closing >= 1 && closing <= 31) || !(due >= 1 && due <= 31))) {
      showToast('Informe o dia de fechamento e o de vencimento (1 a 31).', 'error')
      return
    }
    const ok = await upsertAccount({
      ...form,
      name: form.name.trim(),
      type: form.type || 'checking',
      initial_balance: parseAmount(form.balanceText),
      credit_limit: parseAmount(form.limitText) || null,
      closing_day: isCard ? closing : null,
      due_day: isCard ? due : null,
    })
    if (ok) {
      showToast(form.id ? 'Conta atualizada' : 'Conta criada', 'success')
      setForm(null)
    }
  }

  const setArchived = async (a: Account, value: boolean) => {
    if (await upsertAccount({ ...a, is_archived: value })) {
      showToast(value ? 'Arquivada. Os lançamentos continuam no extrato.' : 'Restaurada', 'success')
      setOpen(null)
    }
  }

  const detail = open ? invoices.get(open.id) : undefined
  const detailList: Transaction[] = open
    ? open.type === 'credit_card'
      ? (invoiceTab === 'open' ? detail?.open : detail?.closed)?.items.slice().sort((a, b) => b.date.localeCompare(a.date)) ?? []
      : transactions.filter(t => t.account_id === open.id).slice(0, 40)
    : []

  return (
    <>
      <TopBar title="Contas e cartões" right={<EyeToggle />} />
      <Page>
        {people.length > 1 && (
          <Segmented
            value={scope}
            onChange={setScope}
            className="mb-3 md:max-w-sm"
            options={[{ value: 'all', label: 'Nosso' }, ...people.map(p => ({ value: p.userId, label: p.isMe ? 'Meu' : p.name }))]}
          />
        )}
        <Card className="grid grid-cols-2 divide-x divide-line py-3.5 mb-5">
          <div className="px-4 min-w-0">
            <p className="text-xs text-muted">Saldo em contas</p>
            <Amount value={totalBanks} sign={totalBanks < 0 ? '-' : null} className={cx('block text-xl font-semibold', totalBanks < 0 ? 'text-expense' : 'text-ink')} />
          </div>
          <div className="px-4 min-w-0">
            <p className="text-xs text-muted">Faturas abertas</p>
            <Amount value={totalOpenInvoices} className="block text-xl font-semibold text-ink" />
          </div>
        </Card>

        {active.length === 0 && (
          <Card className="mb-5">
            <EmptyState
              icon={<Landmark size={22} />}
              title={scope === 'all' ? 'Nenhuma conta ainda' : `Nenhuma conta no nome de ${ownerName(scope) ?? 'quem foi escolhido'}`}
              text={
                scope === 'all'
                  ? 'Cadastre contas e cartões para ver o saldo de cada um e a fatura do cartão. Ligar lançamentos a uma conta é opcional.'
                  : 'Contas marcadas como "Do casal" aparecem só em Nosso.'
              }
            />
          </Card>
        )}

        <div className="md:grid md:grid-cols-2 md:gap-6 md:items-start">
          {banks.length > 0 && (
            <section className="mb-5">
              <SectionTitle>Contas</SectionTitle>
              <Card className="px-4 divide-y divide-line">
                {banks.map(a => {
                  const bal = balances.get(a.id) ?? 0
                  return (
                    <button key={a.id} type="button" onClick={() => setOpen(a)} className="w-full flex items-center gap-3 py-3 text-left active:opacity-60">
                      <AccountIcon a={a} />
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-medium text-ink truncate">{a.name}</p>
                        <p className="text-xs text-muted truncate">
                          {[ACCOUNT_TYPES[a.type].label, a.institution, ownerName(a.owner_user_id)].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <Amount value={bal} sign={bal < 0 ? '-' : null} className={cx('text-base font-semibold', bal < 0 ? 'text-expense' : 'text-ink')} />
                    </button>
                  )
                })}
              </Card>
            </section>
          )}

          {cards.length > 0 && (
            <section className="mb-5">
              <SectionTitle>Cartões</SectionTitle>
              <div className="space-y-2.5">
                {cards.map(c => {
                  const inv = invoices.get(c.id)!
                  const limit = Number(c.credit_limit) || 0
                  const closedPending = inv.closed.total > 0 && inv.closed.due >= format(new Date(), 'yyyy-MM-dd')
                  return (
                    <Card key={c.id} onClick={() => { setInvoiceTab('open'); setOpen(c) }} className="p-4">
                      <div className="flex items-center gap-3">
                        <AccountIcon a={c} />
                        <div className="min-w-0 flex-1">
                          <p className="text-base font-medium text-ink truncate">{c.name}</p>
                          <p className="text-xs text-muted truncate">
                            {c.closing_day && c.due_day ? `Fecha dia ${c.closing_day} · vence dia ${c.due_day}` : 'Toque em Editar e informe o fechamento e o vencimento'}
                            {ownerName(c.owner_user_id) ? ` · ${ownerName(c.owner_user_id)}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-end justify-between gap-2 mt-3">
                        <div>
                          <p className="text-xs text-muted">
                            Fatura aberta · fecha {dm(inv.open.closing)} · vence {dm(inv.open.due)}
                          </p>
                          <Amount value={inv.open.total} className="block text-lg font-semibold text-ink" />
                        </div>
                        {closedPending && (
                          <div className="text-right">
                            {inv.paidByBank ? (
                              <p className="text-xs text-income font-semibold">Anterior paga · fechou {dm(inv.closed.closing)}</p>
                            ) : (
                              <p className="text-xs text-warn font-semibold">Anterior, fechou {dm(inv.closed.closing)} · vence {dm(inv.closed.due)}</p>
                            )}
                            <Amount value={inv.closed.total} className="block text-base font-semibold text-ink" />
                          </div>
                        )}
                      </div>
                      {limit > 0 && (
                        <div className="mt-3">
                          <ProgressBar value={inv.used} max={limit} danger={inv.used > limit * 0.9} />
                          <p className="text-xs text-muted mt-1">
                            Limite usado <Amount value={inv.used} className="text-ink" /> de <Amount value={limit} hidden="•••" />
                          </p>
                        </div>
                      )}
                    </Card>
                  )
                })}
              </div>
            </section>
          )}
        </div>

        <OpenFinanceCard />

        <Button variant="secondary" className="md:max-w-xs" onClick={() => openForm()}>
          <Plus size={18} /> Nova conta ou cartão
        </Button>

        {archived.length > 0 && (
          <div className="mt-6">
            <button type="button" onClick={() => setShowArchived(v => !v)} className="text-sm font-medium text-muted px-1 py-1">
              Arquivadas ({archived.length})
            </button>
            {showArchived && (
              <Card className="mt-2 px-4 divide-y divide-line">
                {archived.map(a => (
                  <div key={a.id} className="flex items-center gap-3 py-2.5">
                    <span className="text-lg opacity-60">{a.icon || ACCOUNT_TYPES[a.type].icon}</span>
                    <span className="flex-1 text-base text-muted truncate">{a.name}</span>
                    <button type="button" onClick={() => setArchived(a, false)} className="text-sm font-medium text-accent flex items-center gap-1 py-1">
                      <ArchiveRestore size={16} /> Restaurar
                    </button>
                  </div>
                ))}
              </Card>
            )}
          </div>
        )}
      </Page>

      {/* Detalhe: extrato da conta ou fatura do cartão */}
      <Sheet
        open={!!open}
        onClose={() => setOpen(null)}
        title={open?.name}
        footer={
          open && (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => { const a = open; setOpen(null); openForm(a) }}>
                <Pencil size={17} /> Editar
              </Button>
              <Button variant="secondary" onClick={() => setArchived(open, true)}>
                <Archive size={17} /> Arquivar
              </Button>
            </div>
          )
        }
      >
        {open && (
          <>
            {open.type === 'credit_card' && detail ? (
              <>
                <Segmented
                  value={invoiceTab}
                  onChange={setInvoiceTab}
                  className="mb-3"
                  options={[
                    { value: 'open', label: 'Fatura aberta' },
                    { value: 'closed', label: 'Última fechada' },
                  ]}
                />
                <InvoiceHeader inv={invoiceTab === 'open' ? detail.open : detail.closed} />
              </>
            ) : (
              <div className="rounded-2xl bg-surface-2 p-4 mb-2">
                <p className="text-xs text-muted">Saldo hoje</p>
                <Amount value={balances.get(open.id) ?? 0} sign={(balances.get(open.id) ?? 0) < 0 ? '-' : null} className="block text-xl font-semibold text-ink" />
                <p className="text-xs text-muted mt-1">
                  Saldo inicial <Amount value={Number(open.initial_balance) || 0} /> + lançamentos ligados a esta conta
                </p>
              </div>
            )}
            <div className="divide-y divide-line">
              {detailList.length === 0 && (
                <p className="text-sm text-muted text-center py-8">
                  Nenhum lançamento ligado. Escolha esta conta ao lançar um gasto ou receita.
                </p>
              )}
              {detailList.map(t => (
                <TransactionRow key={t.id} t={t} extra={dm(t.date)} onClick={() => { setOpen(null); setEditingTx(t) }} />
              ))}
            </div>
          </>
        )}
      </Sheet>

      {/* Criar / editar */}
      <Sheet
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Editar conta' : 'Nova conta ou cartão'}
        footer={<Button onClick={save}>{form?.id ? 'Salvar' : 'Criar'}</Button>}
      >
        {form && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(ACCOUNT_TYPES) as AccountType[]).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setForm({ ...form, type: t })}
                  className={cx(
                    'h-[68px] rounded-2xl border flex flex-col items-center justify-center gap-1 px-1 transition',
                    form.type === t ? 'border-primary bg-primary-soft' : 'border-line bg-surface'
                  )}
                >
                  <span className="text-xl leading-none">{ACCOUNT_TYPES[t].icon}</span>
                  <span className={cx('text-xs leading-tight text-center', form.type === t ? 'text-accent font-semibold' : 'text-muted')}>
                    {ACCOUNT_TYPES[t].label}
                  </span>
                </button>
              ))}
            </div>
            <Field label="Nome">
              <input className={inputClass} value={form.name ?? ''} placeholder={form.type === 'credit_card' ? 'Ex.: Nubank Vinicius' : 'Ex.: Itaú conjunta'} onChange={e => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Banco (opcional)">
              <input className={inputClass} value={form.institution ?? ''} onChange={e => setForm({ ...form, institution: e.target.value })} />
            </Field>
            {form.type === 'credit_card' ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Dia do fechamento">
                    <input className={inputClass} inputMode="numeric" placeholder="5" value={form.closingText} onChange={e => setForm({ ...form, closingText: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
                  </Field>
                  <Field label="Dia do vencimento">
                    <input className={inputClass} inputMode="numeric" placeholder="12" value={form.dueText} onChange={e => setForm({ ...form, dueText: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
                  </Field>
                </div>
                <Field label="Limite (opcional)">
                  <input className={inputClass} inputMode="decimal" placeholder="0,00" value={form.limitText} onChange={e => setForm({ ...form, limitText: e.target.value })} />
                </Field>
              </>
            ) : (
              <Field label="Saldo inicial" hint="Quanto havia na conta quando começou a usar o app. Pode ser negativo.">
                <input className={inputClass} inputMode="decimal" placeholder="0,00" value={form.balanceText} onChange={e => setForm({ ...form, balanceText: e.target.value })} />
              </Field>
            )}
            {people.length > 1 && (
              <Field label="De quem é">
                <Segmented
                  value={form.owner_user_id ?? 'shared'}
                  onChange={v => setForm({ ...form, owner_user_id: v === 'shared' ? null : v })}
                  options={[...people.map(p => ({ value: p.userId, label: p.name })), { value: 'shared', label: 'Do casal' }]}
                />
              </Field>
            )}
            <div>
              <span className="block text-xs font-medium text-muted mb-1.5 ml-1">Cor</span>
              <div className="flex flex-wrap gap-2">
                {COLORS.map(c => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Cor ${c}`}
                    onClick={() => setForm({ ...form, color: c })}
                    className={cx('w-8 h-8 rounded-full', form.color === c && 'ring-2 ring-offset-2 ring-primary ring-offset-surface')}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </Sheet>

      {editingTx && <AddTransaction editingTransaction={editingTx} onClose={() => setEditingTx(null)} />}
    </>
  )
}

function InvoiceHeader({ inv }: { inv: Invoice }) {
  return (
    <div className="rounded-2xl bg-surface-2 p-4 mb-2">
      <p className="text-xs text-muted">
        Compras de {dm(inv.start)} a {dm(inv.closing)} · vence {dm(inv.due)}
      </p>
      <Amount value={inv.total} className="block text-xl font-semibold text-ink mt-0.5" />
    </div>
  )
}
