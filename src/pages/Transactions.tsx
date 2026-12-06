import { useMemo, useState } from 'react'
import { format, isSameMonth, isToday, isYesterday } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Search, X, Receipt, Download } from 'lucide-react'
import { downloadTransactionsCsv } from '../lib/csv'
import { useFinanceData } from '../hooks/useFinanceData'
import { useUI } from '../contexts/UIContext'
import { usePeople } from '../hooks/usePeople'
import { AddTransaction } from '../components/AddTransaction'
import { TransactionRow } from '../components/TransactionRow'
import { isInMonth, parseTxDate, summarize } from '../lib/finance'
import { Amount, Card, Chip, EmptyState, EyeToggle, IconButton, MonthSwitcher, Page, TopBar } from '../components/ui'
import { cx, inputClass } from '../components/ui/styles'
import type { Transaction, TransactionType } from '../types/finance'

const TYPES: { value: 'all' | TransactionType; label: string }[] = [
  { value: 'all', label: 'Tudo' },
  { value: 'expense', label: 'Gastos' },
  { value: 'income', label: 'Receitas' },
  { value: 'investment', label: 'Investimentos' },
]
const METHODS = ['Pix', 'Débito', 'Crédito']

function dayLabel(date: string) {
  const d = parseTxDate(date)
  if (isToday(d)) return 'Hoje'
  if (isYesterday(d)) return 'Ontem'
  return format(d, "EEEE, d 'de' MMM", { locale: ptBR })
}

export function Transactions() {
  const { transactions, accounts, categories } = useFinanceData()
  const { month, setMonth } = useUI()
  const { people, ownerOf, nameOf } = usePeople()
  const [type, setType] = useState<'all' | TransactionType>('all')
  const [person, setPerson] = useState<string | null>(null)
  const [method, setMethod] = useState<string | null>(null)
  const [account, setAccount] = useState<string | null>(null)
  const [upToToday, setUpToToday] = useState(true)
  const [searchOpen, setSearchOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Transaction | null>(null)

  const isCurrentMonth = isSameMonth(month, new Date())
  const todayStr = format(new Date(), 'yyyy-MM-dd')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return transactions.filter(t => {
      if (!isInMonth(t.date, month)) return false
      if (isCurrentMonth && upToToday && t.date.slice(0, 10) > todayStr) return false
      if (type !== 'all' && t.type !== type) return false
      if (method && t.payment_method !== method) return false
      if (account && t.account_id !== account) return false
      if (person && ownerOf(t) !== person) return false
      if (q && !t.description.toLowerCase().includes(q) && !(t.category ?? '').toLowerCase().includes(q)) return false
      return true
    })
  }, [transactions, month, isCurrentMonth, upToToday, todayStr, type, method, account, person, ownerOf, search])

  const totals = useMemo(() => summarize(filtered), [filtered])

  const groups = useMemo(() => {
    const map = new Map<string, Transaction[]>()
    for (const t of filtered) {
      const k = t.date.slice(0, 10)
      if (!map.has(k)) map.set(k, [])
      map.get(k)!.push(t)
    }
    return [...map.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, items]) => ({
        date,
        items: items.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')),
        net: items.reduce((s, t) => s + (t.type === 'income' ? 1 : -1) * (Number(t.amount) || 0), 0),
      }))
  }, [filtered])

  return (
    <>
      <TopBar
        title="Extrato"
        right={
          <>
            <IconButton label="Buscar" active={searchOpen} onClick={() => { setSearchOpen(o => !o); if (searchOpen) setSearch('') }}>
              {searchOpen ? <X size={19} /> : <Search size={19} />}
            </IconButton>
            <MonthSwitcher value={month} onChange={setMonth} />
            <EyeToggle />
          </>
        }
      />
      <Page>
        {searchOpen && (
          <input
            autoFocus
            type="search"
            placeholder="Buscar por descrição ou categoria"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className={cx(inputClass, 'mb-3 anim-down')}
          />
        )}

        {/* Filtros em chips */}
        <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 md:mx-0 md:px-0 pb-1 mb-3">
          {TYPES.map(o => (
            <Chip key={o.value} active={type === o.value} onClick={() => setType(o.value)}>
              {o.label}
            </Chip>
          ))}
          <span className="w-px bg-line shrink-0 my-1" />
          {people.length > 1 &&
            people.map(p => (
              <Chip key={p.userId} active={person === p.userId} onClick={() => setPerson(person === p.userId ? null : p.userId)}>
                {p.isMe ? 'Meus' : p.name}
              </Chip>
            ))}
          {METHODS.map(m => (
            <Chip key={m} active={method === m} onClick={() => setMethod(method === m ? null : m)}>
              {m}
            </Chip>
          ))}
          {accounts
            .filter(a => !a.is_archived)
            .map(a => (
              <Chip key={a.id} active={account === a.id} onClick={() => setAccount(account === a.id ? null : a.id)}>
                {a.name}
              </Chip>
            ))}
          {isCurrentMonth && (
            <Chip active={!upToToday} onClick={() => setUpToToday(v => !v)}>
              Incluir futuros
            </Chip>
          )}
        </div>

        {/* Resumo do filtro */}
        <Card className="grid grid-cols-3 divide-x divide-line py-3 mb-4">
          <Summary label="Entradas" value={totals.income} className="text-income" />
          <Summary label="Saídas" value={totals.expense + totals.investment} className="text-ink" />
          <Summary
            label="Resultado"
            value={totals.balance}
            sign={totals.balance < 0 ? '-' : null}
            className={totals.balance < 0 ? 'text-expense' : 'text-income'}
          />
        </Card>

        {groups.length === 0 ? (
          <EmptyState icon={<Receipt size={22} />} title="Nenhum lançamento" text="Mude o mês ou os filtros para ver mais." />
        ) : (
          <div className="md:grid md:grid-cols-2 md:gap-x-6 md:items-start">
            {groups.map(g => (
              <section key={g.date} className="mb-4 break-inside-avoid">
                <div className="flex items-center justify-between px-1 mb-1.5">
                  <h2 className="text-sm font-semibold text-ink first-letter:uppercase">{dayLabel(g.date)}</h2>
                  <Amount
                    value={g.net}
                    sign={g.net < 0 ? '-' : '+'}
                    className={cx('text-xs font-medium', g.net < 0 ? 'text-muted' : 'text-income')}
                  />
                </div>
                <Card className="px-4 py-0.5 divide-y divide-line">
                  {g.items.map(t => (
                    <TransactionRow key={t.id} t={t} showPerson={!person} extra={t.type === 'expense' ? t.payment_method ?? undefined : undefined} onClick={() => setEditing(t)} />
                  ))}
                </Card>
              </section>
            ))}
          </div>
        )}
        {filtered.length > 0 && (
          <button
            type="button"
            onClick={() =>
              downloadTransactionsCsv(filtered, {
                fileName: `extrato-${format(month, 'yyyy-MM')}.csv`,
                categoryName: t => categories.find(c => c.id === t.category_id)?.name ?? t.category ?? '',
                accountName: t => accounts.find(a => a.id === t.account_id)?.name ?? '',
                personName: t => nameOf(t),
              })
            }
            className="mx-auto mt-2 flex items-center gap-1.5 text-sm font-medium text-accent py-2 px-3"
          >
            <Download size={16} /> Exportar {filtered.length} lançamentos (CSV)
          </button>
        )}
      </Page>

      {editing && <AddTransaction editingTransaction={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function Summary({ label, value, className, sign }: { label: string; value: number; className: string; sign?: '+' | '-' | null }) {
  return (
    <div className="px-3 min-w-0 text-center">
      <p className="text-xs text-muted">{label}</p>
      <Amount value={value} sign={sign} className={cx('block text-sm font-semibold truncate', className)} />
    </div>
  )
}
