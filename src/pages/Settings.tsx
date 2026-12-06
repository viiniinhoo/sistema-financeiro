import { useEffect, useState } from 'react'
import { Copy, LogOut, Minus, Plus, UserPlus, Users } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { useProfile } from '../contexts/ProfileContext'
import { useToast } from '../contexts/ToastContext'
import { useFinanceData } from '../hooks/useFinanceData'
import { usePeople } from '../hooks/usePeople'
import { Button, Card, Page, Segmented, Switch, TopBar } from '../components/ui'
import { cx, inputClass } from '../components/ui/styles'
import type { ThemePreference } from '../types/finance'

const EMOJIS = ['', '😀', '😎', '🦊', '🐼', '🐱', '🐶', '🌻', '⭐', '🚀', '💜', '🍀']
const COLORS = ['#4f46e5', '#7c3aed', '#db2777', '#e11d48', '#ea580c', '#d97706', '#059669', '#0891b2', '#2563eb', '#475569']

type Member = { user_id: string; role: 'owner' | 'member' }

export function Settings() {
  const { user, householdId } = useAuth()
  const { profile, members: profiles, updateProfile } = useProfile()
  const { people } = usePeople()
  const { showToast } = useToast()
  const { accounts } = useFinanceData()
  const [homeDraft, setHomeDraft] = useState<string | null>(null)
  // Rascunho do nome; null = mostra o nome salvo
  const [draft, setDraft] = useState<string | null>(null)
  const name = draft ?? profile?.display_name ?? ''
  const [household, setHousehold] = useState<{ name: string } | null>(null)
  const [roles, setRoles] = useState<Member[]>([])
  const [invite, setInvite] = useState<string | null>(null)
  const [inviting, setInviting] = useState(false)

  useEffect(() => {
    if (!householdId) return
    supabase.from('households').select('name').eq('id', householdId).maybeSingle().then(({ data }) => setHousehold(data))
    supabase
      .from('household_members')
      .select('user_id, role')
      .eq('household_id', householdId)
      .then(({ data }) => setRoles((data as Member[]) ?? []))
  }, [householdId])

  const isOwner = roles.some(r => r.user_id === user?.id && r.role === 'owner')

  const saveName = async () => {
    const clean = name.trim()
    setDraft(null)
    if (!clean || clean === profile?.display_name) return
    const ok = await updateProfile({ display_name: clean })
    if (ok) {
      await supabase.auth.updateUser({ data: { full_name: clean } })
      showToast('Nome atualizado', 'success')
    }
  }

  const saveHomeName = async () => {
    const clean = (homeDraft ?? '').trim()
    setHomeDraft(null)
    if (!householdId || !clean || clean === household?.name) return
    const { error } = await supabase.from('households').update({ name: clean }).eq('id', householdId)
    if (error) {
      showToast('Não foi possível renomear o lar.', 'error')
      return
    }
    setHousehold({ name: clean })
    showToast('Nome do lar atualizado', 'success')
  }

  const createInvite = async () => {
    if (!householdId) return
    setInviting(true)
    const { data, error } = await supabase.rpc('create_household_invite', { p_household_id: householdId })
    setInviting(false)
    if (error) {
      showToast('Não foi possível gerar o convite.', 'error')
      return
    }
    setInvite(String(data))
  }

  const copyInvite = async () => {
    if (!invite) return
    try {
      await navigator.clipboard.writeText(invite)
      showToast('Código copiado', 'success')
    } catch {
      showToast('Copie o código manualmente.', 'info')
    }
  }

  if (!profile) return <TopBar title="Perfil e ajustes" />

  const initial = (profile.display_name || user?.email || '?').charAt(0).toUpperCase()

  return (
    <>
      <TopBar title="Perfil e ajustes" />
      <Page className="md:max-w-2xl">
        {/* Identidade */}
        <Card className="p-4 mb-5">
          <div className="flex items-center gap-3.5">
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center text-white text-2xl font-semibold shrink-0"
              style={{ background: profile.avatar_color || 'var(--c-primary)' }}
            >
              {profile.avatar_emoji || initial}
            </div>
            <div className="min-w-0 flex-1">
              <input
                className={cx(inputClass, 'h-11')}
                value={name}
                aria-label="Seu nome"
                placeholder="Seu nome"
                onChange={e => setDraft(e.target.value)}
                onBlur={saveName}
                onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
              <p className="text-xs text-muted mt-1 ml-1 truncate">{user?.email}</p>
            </div>
          </div>

          <p className="text-xs font-medium text-muted mt-4 mb-2 ml-1">Cor</p>
          <div className="flex flex-wrap gap-2">
            {COLORS.map(c => (
              <button
                key={c}
                type="button"
                aria-label={`Cor ${c}`}
                onClick={() => updateProfile({ avatar_color: c })}
                className={cx('w-8 h-8 rounded-full', profile.avatar_color === c && 'ring-2 ring-offset-2 ring-primary ring-offset-surface')}
                style={{ background: c }}
              />
            ))}
          </div>
          <p className="text-xs font-medium text-muted mt-4 mb-2 ml-1">Figura</p>
          <div className="flex flex-wrap gap-2">
            {EMOJIS.map(e => (
              <button
                key={e || 'inicial'}
                type="button"
                onClick={() => updateProfile({ avatar_emoji: e || null })}
                className={cx(
                  'w-9 h-9 rounded-xl flex items-center justify-center text-lg',
                  (profile.avatar_emoji || '') === e ? 'bg-primary-soft ring-2 ring-primary' : 'bg-surface-2'
                )}
              >
                {e || <span className="text-sm font-semibold text-muted">{initial}</span>}
              </button>
            ))}
          </div>
        </Card>

        <Group title="Aparência e privacidade">
          <Row label="Tema">
            <Segmented<ThemePreference>
              value={profile.theme}
              onChange={v => updateProfile({ theme: v })}
              className="w-[220px]"
              options={[
                { value: 'light', label: 'Claro' },
                { value: 'dark', label: 'Escuro' },
                { value: 'system', label: 'Auto' },
              ]}
            />
          </Row>
          <Row label="Ocultar valores ao abrir" hint="Os valores começam escondidos; toque no olho para ver.">
            <Switch checked={profile.hide_values_default} onChange={v => updateProfile({ hide_values_default: v })} />
          </Row>
          {people.length > 1 && (
            <Row label="Visão ao abrir" hint="Com qual visão o Início, Orçamento, Relatórios, Contas e cartões e Revisar importados abrem. Dá para trocar na hora pelo seletor.">
              <Segmented
                value={profile.default_view ?? ''}
                onChange={v => updateProfile({ default_view: v })}
                className="w-[220px]"
                options={[
                  { value: 'all', label: 'Nosso' },
                  ...people.map(p => ({ value: p.isMe ? 'me' : p.userId, label: p.isMe ? 'Meu' : p.name })),
                ]}
              />
            </Row>
          )}
        </Group>

        <Group title="Lançamentos">
          <Row label="Pagamento padrão">
            <Segmented
              value={profile.default_payment_method || 'Pix'}
              onChange={v => updateProfile({ default_payment_method: v })}
              className="w-[220px]"
              options={['Pix', 'Débito', 'Crédito'].map(m => ({ value: m, label: m }))}
            />
          </Row>
          {accounts.some(a => !a.is_archived) && (
            <Row
              label="Conta ou cartão padrão"
              hint="Já vem marcado no novo gasto. Escolha onde você mais gasta; se for um cartão, o pagamento já vem como Crédito."
            >
              <select
                className={cx(inputClass, 'h-10 w-[180px] appearance-none text-sm')}
                value={profile.default_account_id ?? ''}
                onChange={e => updateProfile({ default_account_id: e.target.value || null })}
              >
                <option value="">Nenhum</option>
                {(['bank', 'card'] as const).map(group => {
                  const list = accounts.filter(a => !a.is_archived && (group === 'card') === (a.type === 'credit_card'))
                  return list.length ? (
                    <optgroup key={group} label={group === 'card' ? 'Cartões' : 'Contas'}>
                      {list.map(a => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </optgroup>
                  ) : null
                })}
              </select>
            </Row>
          )}
          <Row label="Lembrete sem cadastrar" hint="Destaca no Início quando passar desse número de dias.">
            <Stepper value={profile.remind_after_days} min={1} max={30} suffix="dias" onChange={v => updateProfile({ remind_after_days: v })} />
          </Row>
        </Group>

        <Group title="Lar">
          {isOwner ? (
            <div className="px-4 py-3">
              <span className="block text-xs font-medium text-muted mb-1.5 ml-1">Nome do lar</span>
              <input
                className={inputClass}
                value={homeDraft ?? household?.name ?? ''}
                aria-label="Nome do lar"
                onChange={e => setHomeDraft(e.target.value)}
                onBlur={saveHomeName}
                onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
            </div>
          ) : (
            household?.name && <p className="px-4 py-3 text-base text-ink">{household.name}</p>
          )}
          {[...profiles].sort((a, b) => Number(b.user_id === user?.id) - Number(a.user_id === user?.id)).map(p => {
            const role = roles.find(r => r.user_id === p.user_id)?.role
            return (
              <div key={p.user_id} className="flex items-center gap-3 px-4 py-3">
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-semibold shrink-0"
                  style={{ background: p.avatar_color || 'var(--c-primary)' }}
                >
                  {p.avatar_emoji || (p.display_name || '?').charAt(0).toUpperCase()}
                </div>
                <span className="flex-1 text-base text-ink truncate">
                  {p.display_name || 'Sem nome'}
                  {p.user_id === user?.id && <span className="text-xs text-muted ml-1">(você)</span>}
                </span>
                <span className="text-xs text-muted">{role === 'owner' ? 'Dono' : 'Membro'}</span>
              </div>
            )
          })}
          {isOwner && (
            <div className="px-4 py-3">
              {invite ? (
                <div className="rounded-2xl bg-primary-soft p-3.5">
                  <p className="text-xs text-muted">Código de convite (vale 7 dias, uso único)</p>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <span className="text-xl font-semibold tracking-[0.2em] text-accent num">{invite}</span>
                    <button type="button" onClick={copyInvite} className="h-9 px-3 rounded-xl bg-surface text-sm font-medium text-ink flex items-center gap-1.5">
                      <Copy size={15} /> Copiar
                    </button>
                  </div>
                  <p className="text-xs text-muted mt-2">A pessoa cria a conta e digita este código em “Entrar com convite”.</p>
                </div>
              ) : (
                <Button variant="secondary" onClick={createInvite} disabled={inviting}>
                  <UserPlus size={18} /> {inviting ? 'Gerando…' : 'Convidar para o lar'}
                </Button>
              )}
            </div>
          )}
          {!isOwner && roles.length > 0 && (
            <p className="px-4 py-3 text-xs text-muted flex items-center gap-1.5">
              <Users size={14} /> Só o dono do lar pode convidar pessoas.
            </p>
          )}
        </Group>

        <Button variant="dangerSoft" onClick={() => supabase.auth.signOut()} className="mt-2">
          <LogOut size={18} /> Sair da conta
        </Button>
      </Page>
    </>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <h2 className="text-sm font-semibold text-ink mb-2 px-1">{title}</h2>
      <Card className="divide-y divide-line">{children}</Card>
    </section>
  )
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 flex-wrap">
      <div className="min-w-0 flex-1 basis-[140px]">
        <p className="text-base text-ink">{label}</p>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  )
}

function Stepper({ value, min, max, suffix, onChange }: { value: number; min: number; max: number; suffix: string; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-1 bg-surface-2 rounded-xl p-1">
      <button type="button" aria-label="Diminuir" onClick={() => onChange(Math.max(min, value - 1))} className="w-8 h-8 rounded-lg flex items-center justify-center text-accent">
        <Minus size={16} />
      </button>
      <span className="text-sm font-semibold text-ink num min-w-[56px] text-center">
        {value} {suffix}
      </span>
      <button type="button" aria-label="Aumentar" onClick={() => onChange(Math.min(max, value + 1))} className="w-8 h-8 rounded-lg flex items-center justify-center text-accent">
        <Plus size={16} />
      </button>
    </div>
  )
}
