import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Eye, EyeOff, X } from 'lucide-react'
import { addMonths, format, subMonths } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { useUI } from '../../contexts/UIContext'
import { useProfile } from '../../contexts/ProfileContext'
import { formatBRL } from '../../lib/finance'

import { cx } from './styles'

/* ---------------------------------------------------------------------
   Estrutura da página
   --------------------------------------------------------------------- */

// Cabeçalho compacto de 52 px, fixo no topo: avatar + título + ações
export function TopBar({ title, right }: { title: string; right?: React.ReactNode }) {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header
      className={cx(
        'sticky top-0 z-30 bg-app/90 backdrop-blur-xl transition-[border-color]',
        'border-b',
        scrolled ? 'border-line' : 'border-transparent'
      )}
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div className="h-[52px] max-w-5xl mx-auto w-full px-4 md:px-6 flex items-center gap-2.5">
        <Avatar className="md:hidden" />
        <h1 className="flex-1 min-w-0 text-lg font-semibold text-ink truncate">{title}</h1>
        {right && <div className="flex items-center gap-1.5 shrink-0">{right}</div>}
      </div>
    </header>
  )
}

export function Page({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cx('max-w-5xl mx-auto w-full px-4 md:px-6 pt-3 pb-28 md:pb-10', className)}>{children}</div>
  )
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-2.5 mt-1">
      <h2 className="text-sm font-semibold text-ink">{children}</h2>
      {action}
    </div>
  )
}

export function SectionLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link to={to} className="text-sm font-medium text-accent py-1 px-1 -mr-1">
      {children}
    </Link>
  )
}

/* ---------------------------------------------------------------------
   Pequenos controles
   --------------------------------------------------------------------- */

export function Avatar({ className, size = 32 }: { className?: string; size?: number }) {
  const { profile } = useProfile()
  const name = profile?.display_name || '?'
  return (
    <Link
      to="/perfil"
      aria-label="Perfil e ajustes"
      className={cx('rounded-full flex items-center justify-center text-white font-semibold shrink-0', className)}
      style={{ width: size, height: size, background: profile?.avatar_color || 'var(--c-primary)', fontSize: size * 0.42 }}
    >
      {profile?.avatar_emoji || name.charAt(0).toUpperCase()}
    </Link>
  )
}

export function IconButton({
  label,
  onClick,
  children,
  active,
}: {
  label: string
  onClick?: () => void
  children: React.ReactNode
  active?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cx(
        'w-10 h-10 rounded-full flex items-center justify-center active:scale-95 transition',
        active ? 'bg-primary-soft text-accent' : 'text-muted hover:text-ink'
      )}
    >
      {children}
    </button>
  )
}

export function EyeToggle() {
  const { showValues, toggleShowValues } = useUI()
  return (
    <IconButton label={showValues ? 'Ocultar valores' : 'Mostrar valores'} onClick={toggleShowValues}>
      {showValues ? <EyeOff size={19} /> : <Eye size={19} />}
    </IconButton>
  )
}

export function MonthSwitcher({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  return (
    <div className="flex items-center bg-surface-2 rounded-full h-9">
      <button
        type="button"
        aria-label="Mês anterior"
        onClick={() => onChange(subMonths(value, 1))}
        className="w-8 h-9 flex items-center justify-center text-muted active:scale-90"
      >
        <ChevronLeft size={16} />
      </button>
      <span className="text-sm font-medium text-ink min-w-[64px] text-center capitalize num">
        {format(value, 'MMM yy', { locale: ptBR }).replace('.', '')}
      </span>
      <button
        type="button"
        aria-label="Próximo mês"
        onClick={() => onChange(addMonths(value, 1))}
        className="w-8 h-9 flex items-center justify-center text-muted active:scale-90"
      >
        <ChevronRight size={16} />
      </button>
    </div>
  )
}

// Valor em reais que respeita o "olho"
export function Amount({
  value,
  sign,
  className,
  hidden = 'R$ •••',
}: {
  value: number
  sign?: '+' | '-' | null
  className?: string
  hidden?: string
}) {
  const { showValues } = useUI()
  return (
    <span className={cx('num whitespace-nowrap', className)}>
      {showValues ? `${sign ? sign + ' ' : ''}${formatBRL(Math.abs(value))}` : hidden}
    </span>
  )
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: { value: T; label: React.ReactNode; activeClass?: string }[]
  value: T
  onChange: (v: T) => void
  className?: string
}) {
  return (
    <div className={cx('flex bg-surface-2 rounded-xl p-[3px] gap-[3px]', className)} role="tablist">
      {options.map(o => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cx(
              'flex-1 h-9 rounded-[10px] text-sm transition flex items-center justify-center gap-1.5 min-w-0 px-2',
              active ? o.activeClass || 'bg-surface text-ink font-semibold shadow-sm' : 'text-muted font-medium'
            )}
          >
            <span className="truncate">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}

export function Chip({
  active,
  onClick,
  children,
}: {
  active?: boolean
  onClick?: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'h-8 px-3.5 rounded-full text-sm whitespace-nowrap border transition active:scale-95 shrink-0',
        active ? 'bg-primary border-primary text-white font-medium' : 'bg-surface border-line text-muted'
      )}
    >
      {children}
    </button>
  )
}

export function Card({
  children,
  className,
  onClick,
}: {
  children: React.ReactNode
  className?: string
  onClick?: () => void
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cx(
        'bg-surface border border-line rounded-2xl text-left w-full',
        onClick && 'active:scale-[0.98] transition',
        className
      )}
    >
      {children}
    </Tag>
  )
}

// Ícone em quadrado arredondado (emoji ou componente)
export function IconTile({
  children,
  tone = 'primary',
  size = 36,
}: {
  children: React.ReactNode
  tone?: 'primary' | 'income' | 'expense' | 'warn' | 'neutral'
  size?: number
}) {
  const tones = {
    primary: 'bg-primary-soft text-accent',
    income: 'bg-income-soft text-income',
    expense: 'bg-expense-soft text-expense',
    warn: 'bg-warn-soft text-warn border border-warn-line',
    neutral: 'bg-surface-2 text-muted',
  }
  return (
    <div
      className={cx('rounded-xl flex items-center justify-center shrink-0 text-lg', tones[tone])}
      style={{ width: size, height: size }}
    >
      {children}
    </div>
  )
}

export function ProgressBar({ value, max, danger }: { value: number; max: number; danger?: boolean }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
      <div
        className={cx('h-full rounded-full transition-[width] duration-500', danger ? 'bg-expense' : 'bg-primary')}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}

export function EmptyState({ icon, title, text, action }: { icon?: React.ReactNode; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="text-center py-10 px-6">
      {icon && <div className="mx-auto mb-3 w-12 h-12 rounded-2xl bg-surface-2 text-muted flex items-center justify-center">{icon}</div>}
      <p className="text-base font-semibold text-ink">{title}</p>
      {text && <p className="text-sm text-muted mt-1">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Button({
  children,
  onClick,
  variant = 'primary',
  type = 'button',
  disabled,
  className,
  full = true,
}: {
  children: React.ReactNode
  onClick?: () => void
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'dangerSoft'
  type?: 'button' | 'submit'
  disabled?: boolean
  className?: string
  full?: boolean
}) {
  const styles = {
    primary: 'bg-primary text-white',
    secondary: 'bg-surface-2 text-ink',
    danger: 'bg-expense text-white',
    dangerSoft: 'bg-expense-soft text-expense',
    ghost: 'text-muted',
  }
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'h-12 px-5 rounded-2xl text-base font-semibold flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50',
        full && 'w-full',
        styles[variant],
        className
      )}
    >
      {children}
    </button>
  )
}

// Campo de formulário: rótulo pequeno + caixa cinza; fonte 16px no input evita zoom no iPhone
export function Field({ label, children, hint }: { label?: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      {label && <span className="block text-xs font-medium text-muted mb-1.5 ml-1">{label}</span>}
      {children}
      {hint && <span className="block text-xs text-muted mt-1 ml-1">{hint}</span>}
    </label>
  )
}


/* ---------------------------------------------------------------------
   Painel que sobe de baixo (celular) / janela central (tablet)
   --------------------------------------------------------------------- */

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean
  onClose: () => void
  title?: string
  children: React.ReactNode
  footer?: React.ReactNode
}) {
  const { setBottomNavVisible } = useUI()
  const [dragY, setDragY] = useState(0)
  const startY = useRef<number | null>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    if (!open) return
    setBottomNavVisible(false)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCloseRef.current()
    window.addEventListener('keydown', onKey)
    return () => {
      setBottomNavVisible(true)
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [open, setBottomNavVisible])

  if (!open) return null

  // Arrastar para baixo pela alça fecha o painel
  const onTouchStart = (e: React.TouchEvent) => (startY.current = e.touches[0].clientY)
  const onTouchMove = (e: React.TouchEvent) => {
    if (startY.current === null) return
    setDragY(Math.max(0, e.touches[0].clientY - startY.current))
  }
  const onTouchEnd = () => {
    if (dragY > 90) onClose()
    setDragY(0)
    startY.current = null
  }

  return (
    <div className="fixed inset-0 z-[200] flex items-end md:items-center justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-overlay anim-fade" onClick={onClose} />
      <div
        className="relative w-full md:max-w-[480px]"
        style={{ transform: dragY ? `translateY(${dragY}px)` : undefined, transition: dragY ? 'none' : 'transform 0.2s' }}
      >
      <div className="bg-surface rounded-t-[28px] md:rounded-[28px] anim-sheet md:anim-pop flex flex-col max-h-[92dvh] border-t md:border border-line">
        <div
          className="pt-2.5 pb-1 md:hidden cursor-grab touch-none"
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        >
          <div className="w-10 h-1.5 rounded-full bg-line mx-auto" />
        </div>
        {title && (
          <div className="flex items-center justify-between px-5 pt-1 md:pt-5 pb-2">
            <h2 className="text-lg font-semibold text-ink">{title}</h2>
            <button
              type="button"
              aria-label="Fechar"
              onClick={onClose}
              className="w-9 h-9 -mr-1.5 rounded-full bg-surface-2 text-muted flex items-center justify-center"
            >
              <X size={18} />
            </button>
          </div>
        )}
        <div className="overflow-y-auto px-5 pb-4 flex-1 overscroll-contain">{children}</div>
        {footer && (
          <div className="px-5 pt-2 border-t border-line" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)' }}>
            {footer}
          </div>
        )}
        {!footer && <div style={{ height: 'env(safe-area-inset-bottom, 0px)' }} />}
      </div>
      </div>
    </div>
  )
}

// Confirmação (substitui o window.confirm)
export function ConfirmSheet({
  open,
  title,
  text,
  confirmLabel = 'Confirmar',
  danger = true,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  text?: string
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Sheet open={open} onClose={onClose}>
      <div className="pt-3 pb-1 text-center">
        <p className="text-lg font-semibold text-ink">{title}</p>
        {text && <p className="text-sm text-muted mt-1.5">{text}</p>}
        <div className="mt-5 space-y-2">
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

export function Switch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cx('w-12 h-7 rounded-full p-0.5 transition shrink-0', checked ? 'bg-primary' : 'bg-line')}
    >
      <span className={cx('block w-6 h-6 rounded-full bg-white shadow transition-transform', checked && 'translate-x-5')} />
    </button>
  )
}
