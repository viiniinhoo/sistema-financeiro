import { useMemo } from 'react'
import { History } from 'lucide-react'
import { format, differenceInCalendarDays } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { useAuth } from '../contexts/AuthContext'
import { useUI } from '../contexts/UIContext'

// Lançamentos gerados automaticamente (assinaturas) não contam como cadastro manual
const AUTO_CREATORS = ['assinatura']

// Mesma normalização usada no Extrato: prefixo do e-mail ou primeiro nome
function normalizeCreator(raw: string | null | undefined): string | null {
  if (!raw) return null
  const clean = raw.includes('@') ? raw.split('@')[0] : raw.trim().split(' ')[0]
  return clean ? clean.toLowerCase() : null
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function relativeDay(date: Date) {
  const days = differenceInCalendarDays(new Date(), date)
  if (days <= 0) return 'hoje'
  if (days === 1) return 'ontem'
  return `há ${days} dias`
}

type PersonSummary = {
  key: string
  name: string
  lastCreated: any
  lastCreatedAt: Date
  latestDate: string
}

export function LastEntryCard({ transactions }: { transactions: any[] }) {
  const { user } = useAuth()
  const { showValues } = useUI()

  const myKey = normalizeCreator(user?.user_metadata?.full_name || user?.email)

  const people = useMemo(() => {
    const map = new Map<string, PersonSummary>()

    for (const t of transactions) {
      const key = normalizeCreator(t.created_by)
      if (!key || AUTO_CREATORS.includes(key) || !t.created_at || !t.date) continue
      // Parcelas futuras (2/10, 3/10...) não representam a data em que a compra foi feita
      if (t.installment_current && t.installment_current > 1) continue

      const createdAt = new Date(t.created_at)
      const current = map.get(key)

      if (!current) {
        map.set(key, {
          key,
          name: capitalize(t.created_by.includes('@') ? key : t.created_by.trim().split(' ')[0]),
          lastCreated: t,
          lastCreatedAt: createdAt,
          latestDate: t.date,
        })
        continue
      }

      if (createdAt > current.lastCreatedAt) {
        current.lastCreated = t
        current.lastCreatedAt = createdAt
      }
      if (t.date > current.latestDate) current.latestDate = t.date
    }

    return [...map.values()].sort((a, b) => {
      if (a.key === myKey) return -1
      if (b.key === myKey) return 1
      return b.lastCreatedAt.getTime() - a.lastCreatedAt.getTime()
    })
  }, [transactions, myKey])

  if (people.length === 0) return null

  return (
    <div className="mb-8">
      <div className="flex justify-between items-end mb-4">
        <h3 className="text-sm font-bold text-slate-800 uppercase tracking-tight">Último cadastro</h3>
      </div>
      <div className="bg-white border border-slate-100 rounded-2xl shadow-sm divide-y divide-slate-100">
        {people.map(p => {
          const daysSince = differenceInCalendarDays(new Date(), p.lastCreatedAt)
          const stale = daysSince >= 7
          const t = p.lastCreated
          return (
            <div key={p.key} className="p-4 flex items-start gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${stale ? 'bg-amber-50 text-amber-500' : 'bg-indigo-50 text-indigo-600'}`}>
                <History size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-bold text-slate-800">
                    {p.name}
                    {p.key === myKey && <span className="text-[10px] font-bold text-slate-400 ml-1">(você)</span>}
                  </p>
                  <p className={`text-[10px] font-black uppercase tracking-tight whitespace-nowrap ${stale ? 'text-amber-600' : 'text-slate-400'}`}>
                    cadastrou {relativeDay(p.lastCreatedAt)} · {format(p.lastCreatedAt, 'dd/MM')}
                  </p>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 break-words">
                  Último: <span className="font-semibold text-slate-700">{t.description}</span>
                  {' – '}
                  {showValues
                    ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(t.amount || 0)
                    : 'R$ •••'}
                  <span className="text-slate-400"> ({format(new Date(t.date + 'T12:00:00'), 'dd/MM')})</span>
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Lançamentos até{' '}
                  <span className="font-black text-indigo-600">
                    {format(new Date(p.latestDate + 'T12:00:00'), "dd 'de' MMMM", { locale: ptBR })}
                  </span>
                </p>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
