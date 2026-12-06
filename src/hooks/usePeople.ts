import { useCallback, useMemo } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useProfile } from '../contexts/ProfileContext'
import type { Transaction } from '../types/finance'

export type Person = { userId: string; name: string; color: string | null; emoji: string | null; isMe: boolean }

const firstName = (s: string | null | undefined) => {
  if (!s) return ''
  const clean = s.includes('@') ? s.split('@')[0] : s.trim().split(' ')[0]
  return clean.charAt(0).toUpperCase() + clean.slice(1)
}

// Pessoas do lar (eu primeiro) e quem fez cada lançamento
export function usePeople() {
  const { user } = useAuth()
  const { members, profile } = useProfile()

  const people = useMemo<Person[]>(() => {
    const list = members.length ? members : profile ? [profile] : []
    return list
      .map(m => ({
        userId: m.user_id,
        name: firstName(m.display_name) || 'Sem nome',
        color: m.avatar_color,
        emoji: m.avatar_emoji,
        isMe: m.user_id === user?.id,
      }))
      .sort((a, b) => Number(b.isMe) - Number(a.isMe))
  }, [members, profile, user?.id])

  // Dono do lançamento: pelo id novo; nos antigos sem id, pelo nome digitado
  const ownerOf = useCallback(
    (t: Pick<Transaction, 'created_by_user_id' | 'created_by'>): string | null => {
      if (t.created_by_user_id) return t.created_by_user_id
      const n = firstName(t.created_by).toLowerCase()
      return people.find(p => p.name.toLowerCase() === n)?.userId ?? null
    },
    [people]
  )

  const nameOf = useCallback(
    (t: Pick<Transaction, 'created_by_user_id' | 'created_by'>) => {
      const id = ownerOf(t)
      return people.find(p => p.userId === id)?.name || firstName(t.created_by) || '—'
    },
    [people, ownerOf]
  )

  const me = people.find(p => p.isMe) ?? null

  // Visão padrão escolhida no Perfil ('all' | id da pessoa); null = cada tela usa o próprio padrão
  const defaultScope = useMemo<string | null>(() => {
    const v = profile?.default_view
    if (!v) return null
    if (v === 'all') return 'all'
    if (v === 'me') return me?.userId ?? null
    return people.some(p => p.userId === v) ? v : null
  }, [profile?.default_view, me, people])

  return { people, me, ownerOf, nameOf, firstName, defaultScope }
}
