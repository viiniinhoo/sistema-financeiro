import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  Home,
  ListOrdered,
  PieChart,
  Repeat,
  BarChart3,
  Calculator,
  Plus,
  LayoutGrid,
  UserRound,
  Wallet,
} from 'lucide-react'
import { AddTransaction } from './AddTransaction'
import { useUI } from '../contexts/UIContext'
import { Avatar, Sheet } from './ui'
import { cx } from './ui/styles'

type NavEntry = { to: string; label: string; short?: string; icon: React.ElementType }

const MAIN: NavEntry[] = [
  { to: '/', label: 'Início', icon: Home },
  { to: '/transacoes', label: 'Extrato', icon: ListOrdered },
  { to: '/categorias', label: 'Orçamento', icon: PieChart },
]

const MORE: NavEntry[] = [
  { to: '/recorrentes', label: 'Recorrentes', icon: Repeat },
  { to: '/contas', label: 'Contas e cartões', short: 'Contas', icon: Wallet },
  { to: '/analise', label: 'Relatórios', icon: BarChart3 },
  { to: '/calculadora', label: 'Simulador', icon: Calculator },
  { to: '/perfil', label: 'Perfil e ajustes', short: 'Perfil', icon: UserRound },
]

const RAIL: NavEntry[] = [...MAIN, ...MORE.filter(m => m.to !== '/perfil')]

export function Layout({ children }: { children: React.ReactNode }) {
  const { isBottomNavVisible, isAddOpen, setIsAddOpen, setAddType } = useUI()
  const [moreOpen, setMoreOpen] = useState(false)
  const { pathname } = useLocation()

  const isActive = (to: string) => (to === '/' ? pathname === '/' : pathname.startsWith(to))
  const moreActive = MORE.some(m => isActive(m.to))

  const openAdd = () => {
    setAddType('expense')
    setIsAddOpen(true)
    setMoreOpen(false)
  }

  return (
    <div className="min-h-[100dvh] bg-app">
      {/* Tablet e maior: menu lateral estreito */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 z-40 w-[76px] flex-col items-center gap-1 py-4 bg-surface border-r border-line">
        <Avatar size={36} className="mb-3" />
        {RAIL.map(item => (
          <RailItem key={item.to} item={item} active={isActive(item.to)} />
        ))}
        <button
          type="button"
          onClick={openAdd}
          aria-label="Novo lançamento"
          className="mt-auto w-12 h-12 rounded-full bg-primary text-white flex items-center justify-center active:scale-95"
        >
          <Plus size={22} strokeWidth={2.5} />
        </button>
      </aside>

      <main className="md:pl-[76px] min-w-0">{children}</main>

      {/* Celular: barra inferior */}
      {isBottomNavVisible && (
        <nav
          className="md:hidden fixed bottom-0 inset-x-0 z-[110] bg-surface/95 backdrop-blur-xl border-t border-line"
          style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        >
          <div className="h-[60px] flex items-center justify-around px-2">
            <TabItem item={MAIN[0]} active={isActive('/')} />
            <TabItem item={MAIN[1]} active={isActive('/transacoes')} />
            <button
              type="button"
              onClick={openAdd}
              aria-label="Novo lançamento"
              className="w-12 h-12 rounded-full bg-primary text-white flex items-center justify-center active:scale-95 shadow-lg shadow-primary/30"
            >
              <Plus size={24} strokeWidth={2.5} />
            </button>
            <TabItem item={MAIN[2]} active={isActive('/categorias')} />
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className={cx('flex flex-col items-center gap-0.5 w-16 py-1', moreActive || moreOpen ? 'text-accent' : 'text-muted')}
            >
              <LayoutGrid size={21} />
              <span className="text-xs font-medium">Mais</span>
            </button>
          </div>
        </nav>
      )}

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="Mais">
        <div className="grid grid-cols-2 gap-2.5 pb-2">
          {MORE.map(item => {
            const Icon = item.icon
            const active = isActive(item.to)
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMoreOpen(false)}
                className={cx(
                  'flex flex-col items-start justify-between gap-3 h-[88px] rounded-2xl border p-3.5 active:scale-95 transition',
                  active ? 'bg-primary-soft border-primary' : 'bg-surface-2 border-transparent'
                )}
              >
                <Icon size={22} className={active ? 'text-accent' : 'text-muted'} />
                <span className={cx('text-sm font-semibold leading-tight', active ? 'text-accent' : 'text-ink')}>{item.label}</span>
              </Link>
            )
          })}
        </div>
      </Sheet>

      {isAddOpen && <AddTransaction onClose={() => setIsAddOpen(false)} />}
    </div>
  )
}

function TabItem({ item, active }: { item: NavEntry; active: boolean }) {
  const Icon = item.icon
  return (
    <Link
      to={item.to}
      className={cx('flex flex-col items-center gap-0.5 w-16 py-1', active ? 'text-accent' : 'text-muted')}
      aria-current={active ? 'page' : undefined}
    >
      <Icon size={21} strokeWidth={active ? 2.4 : 2} />
      <span className={cx('text-xs', active ? 'font-semibold' : 'font-medium')}>{item.label}</span>
    </Link>
  )
}

function RailItem({ item, active }: { item: NavEntry; active: boolean }) {
  const Icon = item.icon
  return (
    <Link
      to={item.to}
      aria-current={active ? 'page' : undefined}
      className={cx(
        'w-[66px] py-2 rounded-2xl flex flex-col items-center gap-1 transition',
        active ? 'bg-primary-soft text-accent' : 'text-muted hover:text-ink'
      )}
    >
      <Icon size={21} strokeWidth={active ? 2.4 : 2} />
      <span className="text-xs font-medium leading-tight text-center">{item.short || item.label}</span>
    </Link>
  )
}
