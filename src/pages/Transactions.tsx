import { useMemo, useState } from 'react'
import { format, isSameMonth, isToday, isYesterday } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Search, X, Receipt, Download, SlidersHorizontal } from 'lucide-react'
import { downloadTransactionsCsv } from '../lib/csv'
import { useFinanceData } from '../hooks/useFinanceData'
import { useUI } from '../contexts/UIContext'
import { usePeople } from '../hooks/usePeople'
import { AddTransaction } from '../components/AddTransaction'
import { TransactionRow } from '../components/TransactionRow'
import { isInMonth, parseTxDate, summarize } from '../lib/finance'
import { Amount, Button, Card, Chip, EmptyState, EyeToggle, IconButton, MonthSwitcher, Page, Segmented, Sheet, Switch, TopBar } from '../components/ui'
import { cx, inputClass } from '../components/ui/styles'
import type { Category, Transaction, TransactionType } from '../types/finance'

const TYPES: { value: 'all' | TransactionType; label: string }[] = [
  { value: 'all', label: 'Tudo' },
  { value: 'expense', label: 'Gastos' },
  { value: 'income', label: 'Receitas' },
  { value: 'investment', label: 'Invest.' },
]
const METHODS = ['Pix', 'Débito', 'Crédito']

const matchesCategory = (t: Transaction, c: Category) => t.category_id === c.id || (!t.category_id && t.category === c.name)

// Liga/desliga um valor num conjunto (seleção múltipla dentro de um grupo de filtros)
const toggleIn = (set: Set<string>, v: string) => {
  const next = new Set(set)
  if (next.has(v)) next.delete(v)
  else next.add(v)
  return next
}

function dayLabel(date: string) {
  const d = parseTxDate(date)
  if (isToday(d)) return 'Hoje'
  if (isYesterday(d)) return 'Ontem'
  return format(d, "EEEE, d 'de' MMM", { locale: ptBR })
}

export function Transactions() {
  const { transactions, accounts, categories } = useFinanceData()
  const { month, setMonth } = useUI()
  const { people, ownerOf, nameOf, defaultScope } = usePeople()
  const [type, setType] = useState<'all' | TransactionType>('all')
  // Quem: Nosso (tudo) / Meu / outra pessoa — abre na visão padrão do Perfil
  const [picked, setPicked] = useState<string | null>(null)
  const scope = picked ?? defaultScope ?? 'all'
  // Filtros do painel: seleção múltipla dentro de cada grupo; entre grupos vale "e"
  const [methods, setMethods] = useState<Set<string>>(new Set())
  const [accountIds, setAccountIds] = useState<Set<string>>(new Set())
  const [categoryIds, setCategoryIds] = useState<Set<string>>(new Set())
  const [upToToday, setUpToToday] = useState(true)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [allCats, setAllCats] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Transaction | null>(null)

  const isCurrentMonth = isSameMonth(month, new Date())
  const todayStr = format(new Date(), 'yyyy-MM-dd')

  const selectedCats = categories.filter(c => categoryIds.has(c.id))

  // Contas e cartões do painel: só os da pessoa escolhida (em Nosso, todos)
  const visibleAccounts = accounts.filter(a => !a.is_archived && (scope === 'all' || a.owner_user_id === scope))
  const banks = visibleAccounts.filter(a => a.type !== 'credit_card')
  const cards = visibleAccounts.filter(a => a.type === 'credit_card')

  // Categorias do tipo escolhido, as mais usadas no mês primeiro
  const catOptions = useMemo(() => {
    const monthTx = transactions.filter(t => isInMonth(t.date, month))
    return categories
      .filter(c => !c.is_archived && (type === 'all' || c.type === type))
      .map(c => ({ c, n: monthTx.filter(t => matchesCategory(t, c)).length }))
      .sort((a, b) => b.n - a.n || a.c.name.localeCompare(b.c.name))
      .map(x => x.c)
  }, [categories, transactions, month, type])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return transactions.filter(t => {
      if (!isInMonth(t.date, month)) return false
      if (isCurrentMonth && upToToday && t.date.slice(0, 10) > todayStr) return false
      if (type !== 'all' && t.type !== type) return false
      if (scope !== 'all' && ownerOf(t) !== scope) return false
      if (methods.size && !methods.has(t.payment_method ?? '')) return false
      if (accountIds.size && !accountIds.has(t.account_id ?? '')) return false
      if (categoryIds.size && !selectedCats.some(c => matchesCategory(t, c))) return false
      if (q && !t.description.toLowerCase().includes(q) && !(t.category ?? '').toLowerCase().includes(q)) return false
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, month, isCurrentMonth, upToToday, todayStr, type, scope, methods, accountIds, categoryIds, categories, ownerOf, search])

  const totals = useMemo(() => summarize(filtered), [filtered])

  // Filtros ligados, mostrados como etiquetas removíveis ao lado do botão
  const active = [
    ...[...methods].map(m => ({ key: `m-${m}`, label: m, remove: () => setMethods(s => toggleIn(s, m)) })),
    ...[...accountIds].map(id => ({
      key: `a-${id}`,
      label: accounts.find(a => a.id === id)?.name ?? 'Conta',
      remove: () => setAccountIds(s => toggleIn(s, id)),
    })),
    ...selectedCats.map(c => ({ key: `c-${c.id}`, label: `${c.icon ?? ''} ${c.name}`.trim(), remove: () => setCategoryIds(s => toggleIn(s, c.id)) })),
    ...(isCurrentMonth && !upToToday ? [{ key: 'fut', label: 'Com futuros', remove: () => setUpToToday(true) }] : []),
  ]
  const clearFilters = () => {
    setMethods(new Set())
    setAccountIds(new Set())
    setCategoryIds(new Set())
    setUpToToday(true)
  }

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

        {people.length > 1 && (
          <Segmented
            value={scope}
            onChange={setPicked}
            className="mb-2 md:max-w-sm"
            options={[{ value: 'all', label: 'Nosso' }, ...people.map(p => ({ value: p.userId, label: p.isMe ? 'Meu' : p.name }))]}
          />
        )}
        <Segmented value={type} onChange={setType} className="mb-3 md:max-w-sm" options={TYPES} />

        {/* Botão Filtros + filtros ligados (toque no × para tirar) */}
        <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 md:mx-0 md:px-0 pb-1 mb-3">
          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            className={cx(
              'h-8 px-3.5 rounded-full text-sm whitespace-nowrap border flex items-center gap-1.5 shrink-0 active:scale-95',
              active.length ? 'border-primary text-accent font-medium bg-primary-soft' : 'border-line text-ink bg-surface'
            )}
          >
            <SlidersHorizontal size={15} /> Filtros{active.length ? ` · ${active.length}` : ''}
          </button>
          {active.map(f => (
            <Chip key={f.key} active onClick={f.remove}>
              <span className="flex items-center gap-1">
                {f.label} <X size={14} />
              </span>
            </Chip>
          ))}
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
                    <TransactionRow key={t.id} t={t} showPerson={scope === 'all'} extra={t.type === 'expense' ? t.payment_method ?? undefined : undefined} onClick={() => setEditing(t)} />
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

      {/* Painel de filtros, organizado por grupos */}
      <Sheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filtros"
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" full={false} onClick={clearFilters}>
              Limpar
            </Button>
            <Button onClick={() => setFiltersOpen(false)}>
              Ver {filtered.length} lançamento{filtered.length === 1 ? '' : 's'}
            </Button>
          </div>
        }
      >
        <FilterGroup title="Pagamento">
          {METHODS.map(m => (
            <Chip key={m} active={methods.has(m)} onClick={() => setMethods(s => toggleIn(s, m))}>
              {m}
            </Chip>
          ))}
        </FilterGroup>
        {banks.length > 0 && (
          <FilterGroup title="Contas">
            {banks.map(a => (
              <Chip key={a.id} active={accountIds.has(a.id)} onClick={() => setAccountIds(s => toggleIn(s, a.id))}>
                {a.name}
              </Chip>
            ))}
          </FilterGroup>
        )}
        {cards.length > 0 && (
          <FilterGroup title="Cartões">
            {cards.map(a => (
              <Chip key={a.id} active={accountIds.has(a.id)} onClick={() => setAccountIds(s => toggleIn(s, a.id))}>
                {a.name}
              </Chip>
            ))}
          </FilterGroup>
        )}
        {catOptions.length > 0 && (
          <FilterGroup title="Categoria">
            {(allCats ? catOptions : catOptions.slice(0, 8)).map(c => (
              <Chip key={c.id} active={categoryIds.has(c.id)} onClick={() => setCategoryIds(s => toggleIn(s, c.id))}>
                {c.icon} {c.name}
              </Chip>
            ))}
            {!allCats && catOptions.length > 8 && <Chip onClick={() => setAllCats(true)}>+ {catOptions.length - 8}</Chip>}
          </FilterGroup>
        )}
        {isCurrentMonth && (
          <label className="flex items-center justify-between gap-3 p-3 pl-4 rounded-2xl bg-surface-2 mt-1">
            <span>
              <span className="block text-sm font-semibold text-ink">Incluir lançamentos futuros</span>
              <span className="block text-xs text-muted">Parcelas e contas com data depois de hoje</span>
            </span>
            <Switch checked={!upToToday} onChange={v => setUpToToday(!v)} />
          </label>
        )}
      </Sheet>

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

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-4">
      <p className="text-xs font-medium text-muted mb-2 ml-1">{title}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}
