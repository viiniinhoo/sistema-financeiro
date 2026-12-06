import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Lock, Mail, User, Wallet } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { Button, Card, Segmented } from '../components/ui'
import { cx, inputClass } from '../components/ui/styles'

export function Login() {
  const { session } = useAuth()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  if (session) return <Navigate to="/" replace />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setInfo('')
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else {
        if (password.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.')
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: name.trim() } },
        })
        if (error) throw error
        if (!data.session) setInfo('Conta criada! Confirme pelo link enviado ao seu e-mail e depois entre.')
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(
        msg === 'Invalid login credentials'
          ? 'E-mail ou senha inválidos.'
          : msg === 'User already registered'
            ? 'Este e-mail já tem conta. Use “Entrar”.'
            : msg
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-[100dvh] bg-app flex items-center justify-center p-4">
      <div className="w-full max-w-[420px] anim-pop">
        <div className="text-center mb-7">
          <div className="inline-flex w-14 h-14 rounded-2xl bg-primary text-white items-center justify-center mb-4">
            <Wallet size={26} />
          </div>
          <h1 className="text-2xl font-semibold text-ink">Minhas Finanças</h1>
          <p className="text-base text-muted mt-1">Controle financeiro do casal, juntos</p>
        </div>

        <Card className="p-4">
          <Segmented
            value={mode}
            onChange={m => {
              setMode(m)
              setError('')
              setInfo('')
            }}
            className="mb-4"
            options={[
              { value: 'signin', label: 'Entrar' },
              { value: 'signup', label: 'Criar conta' },
            ]}
          />

          {error && <p className="text-sm text-expense bg-expense-soft rounded-2xl p-3 mb-3 anim-down">{error}</p>}
          {info && <p className="text-sm text-income bg-income-soft rounded-2xl p-3 mb-3 anim-down">{info}</p>}

          <form onSubmit={submit} className="space-y-2.5">
            {mode === 'signup' && (
              <IconInput icon={<User size={18} />}>
                <input className={cx(inputClass, 'pl-11')} placeholder="Seu nome" value={name} onChange={e => setName(e.target.value)} required autoComplete="name" />
              </IconInput>
            )}
            <IconInput icon={<Mail size={18} />}>
              <input
                type="email"
                className={cx(inputClass, 'pl-11')}
                placeholder="E-mail"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </IconInput>
            <IconInput icon={<Lock size={18} />}>
              <input
                type="password"
                className={cx(inputClass, 'pl-11')}
                placeholder="Senha"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              />
            </IconInput>
            <div className="pt-2">
              <Button type="submit" disabled={loading}>
                {loading ? 'Aguarde…' : mode === 'signin' ? 'Entrar' : 'Criar conta'}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  )
}

function IconInput({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="relative">
      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted pointer-events-none">{icon}</span>
      {children}
    </div>
  )
}
