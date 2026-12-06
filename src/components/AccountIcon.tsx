import { CreditCard, Landmark } from 'lucide-react'
import type { Account } from '../types/finance'

// Ícone da conta/cartão na cor escolhida
export function AccountIcon({ a, size = 40 }: { a: Account; size?: number }) {
  return (
    <div
      className="rounded-xl flex items-center justify-center text-white shrink-0"
      style={{ width: size, height: size, background: a.color || 'var(--c-primary)' }}
    >
      {a.type === 'credit_card' ? <CreditCard size={size * 0.45} /> : <Landmark size={size * 0.45} />}
    </div>
  )
}
