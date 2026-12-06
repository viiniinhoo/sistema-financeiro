import { createContext, useContext, useEffect, useState } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

type AuthContextType = {
  session: Session | null
  user: User | null
  // Lar ativo do usuário (null = ainda não pertence a nenhum lar)
  householdId: string | null
  loading: boolean
  reloadHousehold: () => Promise<void>
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  householdId: null,
  loading: true,
  reloadHousehold: async () => {},
})

async function fetchHouseholdId(userId: string): Promise<string | null> {
  // 1º: lar ativo escolhido no perfil, se ainda for membro dele
  const { data: profile } = await supabase
    .from('profiles')
    .select('household_id')
    .eq('user_id', userId)
    .maybeSingle()

  const { data: memberships, error } = await supabase
    .from('household_members')
    .select('household_id, role, joined_at')
    .eq('user_id', userId)
    .order('joined_at', { ascending: true })

  if (error) {
    console.error('Erro ao buscar o lar do usuário:', error)
    return null
  }
  if (!memberships || memberships.length === 0) return null

  const preferred = memberships.find(m => m.household_id === profile?.household_id)
  return (preferred ?? memberships[0]).household_id
}

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [householdId, setHouseholdId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  // Para qual usuário o lar já foi buscado (evita mandar para "boas-vindas" logo após o login)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)

  const loadHousehold = async (userId: string | undefined) => {
    if (!userId) {
      setHouseholdId(null)
      setLoading(false)
      return
    }
    try {
      setHouseholdId(await fetchHouseholdId(userId))
    } finally {
      setLoadedFor(userId)
      setLoading(false)
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setUser(session?.user ?? null)
      loadHousehold(session?.user?.id)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session)
      setUser(session?.user ?? null)
      // Renovação de token/atualização de perfil não muda o lar
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'INITIAL_SESSION') {
        loadHousehold(session?.user?.id)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  const reloadHousehold = async () => loadHousehold(user?.id)

  return (
    <AuthContext.Provider
      value={{ session, user, householdId, loading: loading || (!!user && loadedFor !== user.id), reloadHousehold }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
