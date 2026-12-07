import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { differenceInCalendarDays, format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { AlertTriangle, Check, CheckCheck, CreditCard, Inbox, PiggyBank, Repeat, Search, X } from 'lucide-react'
import { useFinanceData } from '../hooks/useFinanceData'
import { usePeople } from '../hooks/usePeople'
import { useToast } from '../contexts/ToastContext'
import { cleanDescription, parseTxDate } from '../lib/finance'
import { looksLikeRecurring } from '../lib/recurring'
import { Amount, Button, Card, EmptyState, EyeToggle, IconButton, Page, Segmented, TopBar } from '../components/ui'
import { cx, inputClass } from '../components/ui/styles'
import type { Transaction } from '../types/finance'

// Busca: trecho da descrição (sem ligar para acento/maiúscula) ou valor ("36,84", "36.84", "R$ 36", "509")
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
function matchesSearch(t: Transaction, q: string) {
  const query = q.trim()
  if (!query) return true
  if (fold(t.description).includes(fold(query))) return true
  const digits = query.replace(/r\$|\s/gi, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace('.', ',')
  if (!/^\d+(,\d{0,2})?$/.test(digits)) return false
  return (Number(t.amount) || 0).toFixed(2).replace('.', ',').startsWith(digits)
}

// Caixinha / RDB: guardar ("Aplicação RDB") ou tirar ("Resgate RDB") é o próprio dinheiro mudando de lugar.
// Não é gasto nem receita. O rendimento ("Remuneração…") é ganho de verdade e fica de fora.
const isSavingsMove = (t: Transaction) =>
  /\brdb\b|caixinha|cofrinho|aplica[cç][aã]o autom|resgate autom/i.test(t.description) && !/remunera|rendimento/i.test(t.description)

// Pagamento da fatura saindo da conta: os gastos já estão no cartão, então não é gasto de novo.
// Ignorar não muda o saldo da conta (o saldo conta os ignorados).
const BILL_NOTE = 'Parece pagamento de fatura de cartão'
const isBillPayment = (t: Transaction) =>
  t.type === 'expense' &&
  (t.notes === BILL_NOTE || /pagamento.{0,12}fatura|pgto.{0,6}fatura|pag\.? fatura/i.test(t.description))

// Caixa de revisão do Open Finance: nada entra nas contas sem passar por aqui.
// Confirmar = vira lançamento normal. Ignorar = fica guardado, fora das contas, e não volta a ser importado.
export function Review() {
  const { pendingImports, ignoredImports, transactions, categories, accounts, recurringItems, reviewImports } = useFinanceData()
  const { people, me, ownerOf, nameOf, defaultScope } = usePeople()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [cats, setCats] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  // Visão: abre em "Meu" (cada um revisa os próprios); dá para ver os da outra pessoa ou os do casal
  const [picked, setPicked] = useState<string | null>(null)
  const scope = picked ?? defaultScope ?? me?.userId ?? 'all'
  const [searchOpen, setSearchOpen] = useState(false)
  const [search, setSearch] = useState('')

  const items = useMemo(
    () =>
      pendingImports
        .filter(t => scope === 'all' || ownerOf(t) === scope)
        .filter(t => matchesSearch(t, search))
        .sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description)),
    [pendingImports, scope, ownerOf, search]
  )
  const countOf = (id: string) => pendingImports.filter(t => id === 'all' || ownerOf(t) === id).length

  // Possível duplicado: lançamento já confirmado (feito à mão) com o mesmo valor e tipo, até 3 dias de diferença, da mesma pessoa
  const dupOf = useMemo(() => {
    const map = new Map<string, Transaction>()
    const manual = transactions.filter(t => t.source !== 'open_finance')
    for (const p of items) {
      const who = ownerOf(p)
      const hit = manual.find(
        t =>
          t.type === p.type &&
          Math.abs(Number(t.amount) - Number(p.amount)) < 0.01 &&
          Math.abs(differenceInCalendarDays(parseTxDate(t.date), parseTxDate(p.date))) <= 3 &&
          (!who || !ownerOf(t) || ownerOf(t) === who)
      )
      if (hit) map.set(p.id, hit)
    }
    return map
  }, [items, transactions, ownerOf])

  // Transferência entre o casal (ex.: Pix da Katy para o Vinicius): saída de um e entrada do outro,
  // mesmo valor, até 1 dia de diferença, os dois vindos do banco. Não é gasto nem receita: ignorar os dois lados
  const isBank = (id: string | null) => {
    const a = accounts.find(x => x.id === id)
    return !!a && a.type !== 'credit_card'
  }
  const transferOf = useMemo(() => {
    const map = new Map<string, Transaction>()
    const imported = [...pendingImports, ...ignoredImports, ...transactions.filter(t => t.source === 'open_finance')]
    for (const p of items) {
      const who = ownerOf(p)
      if (!who || p.type === 'investment') continue
      const hit = imported.find(
        t =>
          t.id !== p.id &&
          t.type !== p.type &&
          t.type !== 'investment' &&
          ownerOf(t) &&
          // Entre vocês dois, ou entre duas contas (não cartão) da mesma pessoa, ex.: Santander → Nubank
          (ownerOf(t) !== who || (isBank(t.account_id) && isBank(p.account_id) && t.account_id !== p.account_id)) &&
          Math.abs(Number(t.amount) - Number(p.amount)) < 0.01 &&
          Math.abs(differenceInCalendarDays(parseTxDate(t.date), parseTxDate(p.date))) <= 1
      )
      if (hit) map.set(p.id, hit)
    }
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, pendingImports, ignoredImports, transactions, ownerOf, accounts])

  // Parece uma assinatura ou conta fixa cadastrada? Ao confirmar, fica ligada a ela (e conta como paga no mês)
  const recurringOf = useMemo(() => {
    const map = new Map<string, (typeof recurringItems)[number]>()
    const active = recurringItems.filter(r => r.is_active)
    for (const p of items) {
      const hit = !p.recurring_item_id && active.find(r => looksLikeRecurring(p, r))
      if (hit) map.set(p.id, hit)
    }
    return map
  }, [items, recurringItems])

  const catOf = (t: Transaction) => cats[t.id] ?? t.category_id ?? recurringOf.get(t.id)?.category_id ?? ''
  const savings = items.filter(isSavingsMove)
  const bills = items.filter(t => isBillPayment(t) && !isSavingsMove(t))
  const safe = items.filter(t => !dupOf.has(t.id) && !transferOf.has(t.id) && !t.notes && !isSavingsMove(t) && !isBillPayment(t))

  const confirm = async (list: Transaction[]) => {
    setBusy(true)
    // Agrupa pela categoria escolhida (e pelo recorrente reconhecido) para gravar em poucas chamadas
    const groups = new Map<string, { cat: string; rec: string | null; ids: string[] }>()
    for (const t of list) {
      const rec = recurringOf.get(t.id)?.id ?? null
      const key = `${catOf(t)}|${rec ?? ''}`
      const g = groups.get(key) ?? { cat: catOf(t), rec, ids: [] }
      g.ids.push(t.id)
      groups.set(key, g)
    }
    let ok = true
    for (const g of groups.values()) {
      const changes: Partial<Transaction> = { status: 'confirmed', category_id: g.cat || null }
      if (g.rec) changes.recurring_item_id = g.rec
      ok = (await reviewImports(g.ids, changes)) && ok
    }
    setBusy(false)
    if (ok) showToast(list.length === 1 ? 'Confirmado' : `${list.length} confirmados`, 'success')
  }

  const ignore = async (t: Transaction) => {
    setBusy(true)
    if (await reviewImports([t.id], { status: 'ignored' })) showToast('Ignorado: não conta como gasto nem receita.', 'success')
    setBusy(false)
  }

  const ignoreAll = async (list: Transaction[], message: string) => {
    setBusy(true)
    if (await reviewImports(list.map(t => t.id), { status: 'ignored' })) showToast(message, 'success')
    setBusy(false)
  }
  const ignoreSavings = () => ignoreAll(savings, `${savings.length} movimentações da caixinha ignoradas. Nada foi apagado.`)
  const ignoreBills = () =>
    ignoreAll(bills, `${bills.length === 1 ? '1 pagamento de fatura ignorado' : `${bills.length} pagamentos de fatura ignorados`}. O saldo da conta não muda.`)

  const accountName = (id: string | null) => accounts.find(a => a.id === id)?.name

  return (
    <>
      <TopBar
        title="Revisar importados"
        right={
          <>
            <IconButton
              label="Buscar"
              active={searchOpen}
              onClick={() => {
                setSearchOpen(o => !o)
                if (searchOpen) setSearch('')
              }}
            >
              {searchOpen ? <X size={19} /> : <Search size={19} />}
            </IconButton>
            <EyeToggle />
          </>
        }
      />
      <Page>
        {searchOpen && (
          <input
            autoFocus
            type="search"
            placeholder="Buscar por descrição ou valor (ex.: ifood, 36,84)"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className={cx(inputClass, 'mb-3 anim-down')}
          />
        )}
        {people.length > 1 && (
          <Segmented
            value={scope}
            onChange={setPicked}
            className="mb-3 md:max-w-sm"
            options={[
              ...people.map(p => ({ value: p.userId, label: `${p.isMe ? 'Meu' : p.name} (${countOf(p.userId)})` })),
              { value: 'all', label: `Nosso (${countOf('all')})` },
            ]}
          />
        )}
        {items.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Inbox size={22} />}
              title={scope === 'all' || pendingImports.length === 0 ? 'Nada para revisar' : `Nada para revisar ${scope === me?.userId ? 'no seu nome' : 'no nome de ' + (people.find(p => p.userId === scope)?.name ?? '')}`}
              text="Quando o banco trouxer lançamentos novos, eles aparecem aqui antes de entrar nas contas."
              action={
                <Button variant="secondary" full={false} onClick={() => navigate('/contas')}>
                  Ir para Contas e cartões
                </Button>
              }
            />
          </Card>
        ) : (
          <>
            <p className="text-sm text-muted mb-3 px-1">
              Confira a categoria e confirme. Se você já tinha lançado à mão, toque em <b className="text-ink">Ignorar</b>: nada é apagado.
            </p>
            {(safe.length > 1 || savings.length > 0 || bills.length > 0) && (
              <div className="flex flex-col md:flex-row gap-2 mb-4">
                {safe.length > 1 && (
                  <Button className="md:max-w-sm" disabled={busy} onClick={() => confirm(safe)}>
                    <CheckCheck size={18} /> Confirmar {safe.length} sem alerta
                  </Button>
                )}
                {savings.length > 0 && (
                  <Button variant="secondary" className="md:max-w-sm" disabled={busy} onClick={ignoreSavings}>
                    <PiggyBank size={18} /> Ignorar {savings.length} da caixinha
                  </Button>
                )}
                {bills.length > 0 && (
                  <Button variant="secondary" className="md:max-w-sm" disabled={busy} onClick={ignoreBills}>
                    <CreditCard size={18} /> Ignorar {bills.length === 1 ? '1 pagamento' : `${bills.length} pagamentos`} de fatura
                  </Button>
                )}
              </div>
            )}

            <div className="space-y-2.5 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
              {items.map(t => {
                const savingsMove = isSavingsMove(t)
                const billPay = !savingsMove && isBillPayment(t)
                const transfer = savingsMove || billPay ? undefined : transferOf.get(t.id)
                const dup = transfer || savingsMove || billPay ? undefined : dupOf.get(t.id)
                const usable = categories.filter(c => !c.is_archived && c.type === (t.type === 'income' ? 'income' : 'expense'))
                return (
                  <Card key={t.id} className="p-4">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-medium text-ink break-words">{cleanDescription(t.description)}</p>
                        <p className="text-xs text-muted mt-0.5">
                          {[
                            format(parseTxDate(t.date), "dd 'de' MMM", { locale: ptBR }),
                            accountName(t.account_id),
                            nameOf(t),
                            t.installment_total ? `${t.installment_current}/${t.installment_total}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      <Amount
                        value={t.amount}
                        sign={t.type === 'income' ? '+' : '-'}
                        className={cx('text-base font-semibold shrink-0', t.type === 'income' ? 'text-income' : 'text-ink')}
                      />
                    </div>

                    {(savingsMove || billPay || transfer || dup || t.notes) && (
                      <div className="mt-3 rounded-xl bg-warn-soft border border-warn-line text-warn text-xs px-3 py-2 flex gap-2">
                        <AlertTriangle size={15} className="shrink-0 mt-px" />
                        <span>
                          {savingsMove
                            ? `Movimentação da caixinha (${t.type === 'expense' ? 'dinheiro guardado' : 'dinheiro resgatado'}): não é gasto nem receita. Ignore.`
                            : billPay
                            ? 'Pagamento de fatura: os gastos já estão no cartão. Ignore; o saldo da conta continua certo.'
                            : transfer && ownerOf(transfer) === ownerOf(t)
                            ? `Parece transferência entre ${ownerOf(t) === me?.userId ? 'suas contas' : `contas de ${nameOf(t)}`}: ${t.type === 'expense' ? 'entrada' : 'saída'} em ${accountName(transfer.account_id) ?? 'outra conta'} em ${format(parseTxDate(transfer.date), 'dd/MM')}. Ignore os dois lados.`
                            : transfer
                            ? `Parece transferência entre vocês: ${t.type === 'expense' ? 'entrada' : 'saída'} de ${nameOf(transfer)} em ${format(parseTxDate(transfer.date), 'dd/MM')}. Ignore os dois lados.`
                            : dup
                            ? `Parece já lançado: “${cleanDescription(dup.description)}” em ${format(parseTxDate(dup.date), 'dd/MM')}.`
                            : t.notes}
                        </span>
                      </div>
                    )}

                    {!savingsMove && !billPay && !transfer && !dup && !t.notes && recurringOf.get(t.id) && (
                      <div className="mt-3 rounded-xl bg-primary-soft text-accent text-xs px-3 py-2 flex gap-2">
                        <Repeat size={15} className="shrink-0 mt-px" />
                        <span>
                          Parece {recurringOf.get(t.id)!.kind === 'subscription' ? 'a assinatura' : 'a conta fixa'} “{recurringOf.get(t.id)!.name}”. Ao
                          confirmar, ela fica paga no mês.
                        </span>
                      </div>
                    )}

                    {!transfer && !dup && (t.installment_total ?? 0) > 1 && (t.installment_current ?? 0) < (t.installment_total ?? 0) && (
                      <p className="mt-2 text-xs text-muted">
                        Compra em {t.installment_total}x: ao confirmar,{' '}
                        {(t.installment_current ?? 0) + 1 === t.installment_total
                          ? `a parcela ${t.installment_total} entra no próximo mês.`
                          : `as parcelas ${(t.installment_current ?? 0) + 1} a ${t.installment_total} entram nos próximos meses.`}
                      </p>
                    )}

                    <div className="flex gap-2 mt-3">
                      <select
                        aria-label="Categoria"
                        className={cx(inputClass, 'h-10 text-sm flex-1 min-w-0 appearance-none')}
                        value={catOf(t)}
                        onChange={e => setCats(c => ({ ...c, [t.id]: e.target.value }))}
                      >
                        <option value="">Sem categoria</option>
                        {usable.map(c => (
                          <option key={c.id} value={c.id}>
                            {c.icon} {c.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => ignore(t)}
                        className={cx(
                          'h-10 px-3 rounded-xl text-sm font-semibold flex items-center gap-1 shrink-0 disabled:opacity-50',
                          savingsMove || transfer || dup || t.notes ? 'bg-warn-soft text-warn' : 'bg-surface-2 text-muted'
                        )}
                      >
                        <X size={16} /> Ignorar
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => confirm([t])}
                        className="h-10 px-3 rounded-xl text-sm font-semibold flex items-center gap-1 shrink-0 bg-primary text-white disabled:opacity-50"
                      >
                        <Check size={16} /> Confirmar
                      </button>
                    </div>
                  </Card>
                )
              })}
            </div>
          </>
        )}
      </Page>
    </>
  )
}
