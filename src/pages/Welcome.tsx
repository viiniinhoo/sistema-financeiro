import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Home, KeyRound, LogOut } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { Button, Card, Field, Segmented } from '../components/ui'
import { inputClass } from '../components/ui/styles'

// Primeiro acesso de quem ainda não pertence a um lar: criar o próprio ou entrar com convite
export function Welcome() {
  const { user, householdId, reloadHousehold } = useAuth()
  const { showToast } = useToast()
  const [mode, setMode] = useState<'create' | 'join'>('create')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  if (householdId) return <Navigate to="/" replace />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const { error } =
      mode === 'create'
        ? await supabase.rpc('create_household', { p_name: name.trim() || 'Nosso lar' })
        : await supabase.rpc('accept_household_invite', { p_code: code.trim() })
    setBusy(false)
    if (error) {
      showToast(mode === 'join' ? 'Código inválido ou vencido. Peça um novo ao dono do lar.' : 'Não foi possível criar o lar.', 'error')
      return
    }
    await reloadHousehold()
  }

  const firstName = (user?.user_metadata?.full_name || '').split(' ')[0]

  return (
    <div className="min-h-[100dvh] bg-app flex items-center justify-center p-4">
      <div className="w-full max-w-[420px] anim-pop">
        <div className="w-14 h-14 rounded-2xl bg-primary text-white flex items-center justify-center mb-5">
          <Home size={26} />
        </div>
        <h1 className="text-2xl font-semibold text-ink">Bem-vindo{firstName ? `, ${firstName}` : ''}!</h1>
        <p className="text-base text-muted mt-1 mb-6">
          Cada lar vê só os próprios lançamentos. Crie o seu ou entre no lar de alguém com um código de convite.
        </p>

        <Card className="p-4">
          <Segmented
            value={mode}
            onChange={setMode}
            className="mb-4"
            options={[
              { value: 'create', label: 'Criar meu lar' },
              { value: 'join', label: 'Tenho convite' },
            ]}
          />
          <form onSubmit={submit} className="space-y-4">
            {mode === 'create' ? (
              <Field label="Nome do lar">
                <input className={inputClass} value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Casa da Ana e do João" />
              </Field>
            ) : (
              <Field label="Código de convite" hint="O dono do lar gera o código em Perfil e ajustes.">
                <input
                  className={inputClass + ' uppercase tracking-[0.2em]'}
                  value={code}
                  onChange={e => setCode(e.target.value)}
                  placeholder="ABCD1234"
                  autoCapitalize="characters"
                  required
                />
              </Field>
            )}
            <Button type="submit" disabled={busy}>
              {mode === 'create' ? <Home size={18} /> : <KeyRound size={18} />}
              {busy ? 'Aguarde…' : mode === 'create' ? 'Criar lar' : 'Entrar no lar'}
            </Button>
          </form>
        </Card>

        <button type="button" onClick={() => supabase.auth.signOut()} className="mt-5 mx-auto flex items-center gap-1.5 text-sm text-muted py-2">
          <LogOut size={15} /> Sair ({user?.email})
        </button>
      </div>
    </div>
  )
}
