import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { format, formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { ChevronRight, Inbox, Link2, RefreshCw } from 'lucide-react'
import { useFinanceData } from '../hooks/useFinanceData'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { Button, Card, Field, IconTile, SectionTitle, Sheet } from './ui'
import { cx, inputClass } from './ui/styles'

// Open Finance (Meu Pluggy): conectar o banco, sincronizar e ir para a revisão.
// Cada pessoa vê só as próprias conexões; as chaves ficam nos segredos do Supabase.
export function OpenFinanceCard() {
  const { bankConnections, pendingImports, accounts, callPluggy } = useFinanceData()
  const { user } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [linking, setLinking] = useState(false)
  const [itemId, setItemId] = useState('')
  const [importFrom, setImportFrom] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [busy, setBusy] = useState<string | null>(null)

  const mine = bankConnections.filter(c => c.user_id === user?.id)
  // O conector se chama "MeuPluggy": mostra os nomes das contas que vieram dessa conexão
  const connectionName = (id: string, institution: string | null) => {
    const names = accounts.filter(a => a.connection_id === id && !a.is_archived).map(a => a.name)
    return names.length ? names.join(' · ') : institution || 'Banco conectado'
  }

  useEffect(() => {
    let alive = true
    callPluggy('status').then(r => alive && setConfigured(!!r.configured))
    return () => {
      alive = false
    }
    // Só ao abrir a tela
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const report = (r: { imported?: number; ignored?: number; errors?: string[]; error?: string }) => {
    if (r.error) return showToast(r.error, 'error')
    const n = r.imported ?? 0
    if (r.errors?.length) {
      showToast(r.errors[0], 'error')
      if (n === 0) return
    }
    showToast(n === 0 ? 'Tudo em dia: nada novo no banco.' : `${n} lançamento${n > 1 ? 's' : ''} para revisar`, 'success')
  }

  const sync = async (connectionId?: string) => {
    setBusy(connectionId ?? 'all')
    report(await callPluggy('sync', connectionId ? { connectionId } : {}))
    setBusy(null)
  }

  const link = async () => {
    // Aceita o código puro ou o link inteiro copiado do Meu Pluggy
    const id = itemId.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0] ?? ''
    if (!id) {
      showToast('Não achei o código. Cole o Item ID copiado na Demo da Pluggy.', 'error')
      return
    }
    setBusy('link')
    const r = await callPluggy('link', { itemId: id, importFrom })
    if (r.error) {
      setBusy(null)
      showToast(r.error, 'error')
      return
    }
    showToast(`${r.institution ?? 'Banco'} conectado: ${r.accounts ?? 0} conta(s). Buscando lançamentos…`, 'success')
    setLinking(false)
    setItemId('')
    report(await callPluggy('sync'))
    setBusy(null)
  }

  // Sem chave e sem conexão: não mostra nada para quem não usa Open Finance
  if (configured === false && mine.length === 0 && pendingImports.length === 0) return null

  return (
    <section className="mb-5">
      <SectionTitle
        action={
          mine.length > 1 && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => sync()}
              className="text-sm font-medium text-accent py-1 px-1 -mr-1 flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw size={15} className={cx(busy === 'all' && 'animate-spin')} />
              {busy === 'all' ? 'Atualizando…' : 'Atualizar todos'}
            </button>
          )
        }
      >
        Open Finance
      </SectionTitle>
      <Card className="px-4 divide-y divide-line">
        {pendingImports.length > 0 && (
          <button type="button" onClick={() => navigate('/revisar')} className="w-full flex items-center gap-3 py-3 text-left active:opacity-60">
            <IconTile tone="warn" size={34}>
              <Inbox size={18} />
            </IconTile>
            <p className="flex-1 text-sm text-ink">
              {pendingImports.length} importado{pendingImports.length > 1 ? 's' : ''} para revisar
            </p>
            <ChevronRight size={16} className="text-muted" />
          </button>
        )}

        {mine.map(c => (
          <div key={c.id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-base font-medium text-ink truncate">{connectionName(c.id, c.institution)}</p>
              <p className={cx('text-xs truncate', c.last_error ? 'text-expense' : 'text-muted')}>
                {c.last_error
                  ? c.last_error
                  : c.last_sync_at
                    ? `Atualizado ${formatDistanceToNow(new Date(c.last_sync_at), { locale: ptBR, addSuffix: true })}`
                    : 'Ainda não sincronizado'}
              </p>
            </div>
            <button
              type="button"
              aria-label="Sincronizar agora"
              disabled={!!busy}
              onClick={() => sync(c.id)}
              className="w-9 h-9 rounded-full bg-surface-2 text-ink flex items-center justify-center shrink-0 disabled:opacity-50"
            >
              <RefreshCw size={16} className={cx((busy === c.id || busy === 'all') && 'animate-spin')} />
            </button>
          </div>
        ))}

        {configured && (
          <button type="button" onClick={() => setLinking(true)} className="w-full flex items-center gap-3 py-3 text-left active:opacity-60">
            <IconTile tone="primary" size={34}>
              <Link2 size={18} />
            </IconTile>
            <p className="flex-1 text-sm font-medium text-accent">{mine.length ? 'Conectar outro banco' : 'Conectar meu banco'}</p>
          </button>
        )}
        {configured === null && mine.length === 0 && <p className="text-sm text-muted py-3">Verificando…</p>}
      </Card>

      <Sheet
        open={linking}
        onClose={() => setLinking(false)}
        title="Conectar banco"
        footer={
          <Button onClick={link} disabled={busy === 'link'}>
            {busy === 'link' ? 'Conectando…' : 'Conectar e buscar'}
          </Button>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-muted">
            No painel da Pluggy (dashboard.pluggy.ai), abra sua aplicação, clique em <b className="text-ink">Ir para Demo</b>,
            conecte o <b className="text-ink">MeuPluggy</b> com sua conta e use o menu de três pontinhos →{' '}
            <b className="text-ink">Copiar Item ID</b>. Não é senha: só diz qual conexão usar.
          </p>
          <Field label="Item ID">
            <input
              className={inputClass}
              value={itemId}
              autoComplete="off"
              spellCheck={false}
              placeholder="Cole o Item ID"
              onChange={e => setItemId(e.target.value)}
            />
          </Field>
          <Field
            label="Importar a partir de"
            hint="O que veio antes desta data você já lançou à mão, então não será importado. Hoje é o mais seguro."
          >
            <input type="date" className={inputClass} value={importFrom} onChange={e => setImportFrom(e.target.value)} />
          </Field>
          <p className="text-xs text-muted">
            Os lançamentos chegam para revisão e só contam como gasto ou receita depois que você confirmar.
          </p>
        </div>
      </Sheet>
    </section>
  )
}
