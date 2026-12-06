import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './AuthContext'
import { useToast } from './ToastContext'
import type { Profile } from '../types/finance'

type ProfileContextType = {
  profile: Profile | null
  // Perfis de todos os membros do lar (para mostrar nomes/avatares)
  members: Profile[]
  loading: boolean
  updateProfile: (changes: Partial<Omit<Profile, 'user_id' | 'created_at' | 'updated_at'>>) => Promise<boolean>
}

const ProfileContext = createContext<ProfileContextType>({
  profile: null,
  members: [],
  loading: true,
  updateProfile: async () => false,
})

export function ProfileProvider({ children }: { children: React.ReactNode }) {
  const { user, householdId } = useAuth()
  const { showToast } = useToast()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [members, setMembers] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!user) {
      setProfile(null)
      setMembers([])
      setLoading(false)
      return
    }
    const [own, others] = await Promise.all([
      supabase.from('profiles').select('*').eq('user_id', user.id).maybeSingle(),
      householdId
        ? supabase.from('profiles').select('*').eq('household_id', householdId)
        : Promise.resolve({ data: [] as Profile[], error: null }),
    ])

    let ownProfile = own.data as Profile | null
    // Usuário sem perfil (não deveria acontecer após a Fase 1): cria na hora
    if (!ownProfile && !own.error) {
      const { data } = await supabase
        .from('profiles')
        .insert({ user_id: user.id, display_name: user.user_metadata?.full_name ?? null, household_id: householdId })
        .select()
        .single()
      ownProfile = data as Profile | null
    }

    setProfile(ownProfile)
    setMembers((others.data as Profile[]) ?? [])
    setLoading(false)
  }, [user, householdId])

  useEffect(() => {
    load()
  }, [load])

  // Tema: aplica a classe .dark no <html> e guarda a escolha para o próximo carregamento
  const themePref = profile?.theme
  useEffect(() => {
    if (!themePref) return
    localStorage.setItem('theme', themePref)
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = themePref === 'dark' || (themePref === 'system' && media.matches)
      document.documentElement.classList.toggle('dark', dark)
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0c0d12' : '#f6f7fb')
    }
    apply()
    if (themePref === 'system') {
      media.addEventListener('change', apply)
      return () => media.removeEventListener('change', apply)
    }
  }, [themePref])

  const updateProfile: ProfileContextType['updateProfile'] = async changes => {
    if (!user) return false
    const { data, error } = await supabase
      .from('profiles')
      .update(changes)
      .eq('user_id', user.id)
      .select()
      .single()
    if (error) {
      showToast('Não foi possível salvar suas preferências. Tente de novo.', 'error')
      return false
    }
    setProfile(data as Profile)
    setMembers(prev => prev.map(m => (m.user_id === user.id ? (data as Profile) : m)))
    return true
  }

  return (
    <ProfileContext.Provider value={{ profile, members, loading, updateProfile }}>
      {children}
    </ProfileContext.Provider>
  )
}

export const useProfile = () => useContext(ProfileContext)
