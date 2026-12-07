// =====================================================================
// Edge Function "pluggy-sync": busca contas e transações no Meu Pluggy.
//
// As chaves ficam SÓ nos segredos do Supabase (Edge Functions → Secrets):
//   PLUGGY_<NOME>_EMAIL          e-mail com que a pessoa entra no app
//   PLUGGY_<NOME>_CLIENT_ID      Client ID do Meu Pluggy dela
//   PLUGGY_<NOME>_CLIENT_SECRET  Client Secret do Meu Pluggy dela
// Cada pessoa só usa a própria chave: o e-mail de quem chamou escolhe o par.
//
// Ações (POST JSON):
//   { action: "status" }                               → a pessoa tem chave cadastrada?
//   { action: "link", itemId, importFrom }             → liga um banco (Item ID) e suas contas
//   { action: "sync", connectionId? }                  → importa transações novas
//   Agendamento (pg_cron): POST com o cabeçalho x-cron-secret = segredo SYNC_CRON_SECRET
//                          → sincroniza as conexões de todas as pessoas, cada uma com a própria chave
// Tudo que é importado entra como "pending_review" (aparece em Revisar importados).
// =====================================================================
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

const PLUGGY = 'https://api.pluggy.ai'
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

type Creds = { clientId: string; clientSecret: string }

function credsFor(email: string): Creds | null {
  const env = Deno.env.toObject()
  for (const [k, v] of Object.entries(env)) {
    const m = k.match(/^PLUGGY_(.+)_EMAIL$/)
    if (!m || v.trim().toLowerCase() !== email.trim().toLowerCase()) continue
    const clientId = env[`PLUGGY_${m[1]}_CLIENT_ID`]
    const clientSecret = env[`PLUGGY_${m[1]}_CLIENT_SECRET`]
    if (clientId && clientSecret) return { clientId: clientId.trim(), clientSecret: clientSecret.trim() }
  }
  return null
}

async function pluggyKey(c: Creds): Promise<string> {
  const r = await fetch(`${PLUGGY}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: c.clientId, clientSecret: c.clientSecret }),
  })
  if (!r.ok) throw new Error(`Pluggy recusou a chave (${r.status}). Confira o Client ID e o Client Secret.`)
  return (await r.json()).apiKey
}

async function pget<T>(key: string, path: string): Promise<T> {
  const r = await fetch(`${PLUGGY}${path}`, { headers: { 'X-API-KEY': key } })
  if (!r.ok) throw new Error(`Pluggy ${r.status} em ${path.split('?')[0]}: ${(await r.text()).slice(0, 200)}`)
  return r.json()
}

// ---------------------------------------------------------------------
// Tipos mínimos da API da Pluggy
// ---------------------------------------------------------------------
type PItem = { id: string; status: string; connector?: { name?: string } }
type PAccount = {
  id: string
  type: 'BANK' | 'CREDIT' | string
  subtype?: string
  name: string
  marketingName?: string | null
  balance?: number
  creditData?: { creditLimit?: number | null; balanceCloseDate?: string | null; balanceDueDate?: string | null } | null
}
type PTransaction = {
  id: string
  description: string
  amount: number
  date: string
  type: 'DEBIT' | 'CREDIT'
  status?: 'POSTED' | 'PENDING'
  category?: string | null
  operationType?: string | null
  creditCardMetadata?: { installmentNumber?: number; totalInstallments?: number } | null
}

const dayOf = (iso?: string | null) => (iso ? Number(iso.slice(8, 10)) || null : null)
const ymd = (d: Date) => d.toISOString().slice(0, 10)

// ---------------------------------------------------------------------
// Contas: cria/atualiza as contas do app a partir das contas do banco
// ---------------------------------------------------------------------
async function upsertAccounts(
  db: SupabaseClient,
  key: string,
  conn: { id: string; item_id: string; household_id: string; user_id: string; institution: string | null }
) {
  const { results } = await pget<{ results: PAccount[] }>(key, `/accounts?itemId=${conn.item_id}`)
  const out: { appId: string; p: PAccount; isCard: boolean }[] = []
  for (const p of results) {
    const isCard = p.type === 'CREDIT'
    const row = {
      household_id: conn.household_id,
      owner_user_id: conn.user_id,
      connection_id: conn.id,
      external_id: p.id,
      type: isCard ? 'credit_card' : p.subtype === 'SAVINGS_ACCOUNT' ? 'savings' : 'checking',
      institution: conn.institution,
      credit_limit: isCard ? p.creditData?.creditLimit ?? null : null,
      closing_day: isCard ? dayOf(p.creditData?.balanceCloseDate) : null,
      due_day: isCard ? dayOf(p.creditData?.balanceDueDate) : null,
    }
    const { data: existing } = await db
      .from('accounts')
      .select('id, closing_day, due_day, credit_limit')
      .eq('household_id', conn.household_id)
      .eq('external_id', p.id)
      .maybeSingle()
    if (existing) {
      // Nome e cor escolhidos no app são preservados. Fechamento, vencimento e limite
      // editados no app também: o banco só preenche o que estiver vazio
      await db
        .from('accounts')
        .update({
          ...row,
          closing_day: existing.closing_day ?? row.closing_day,
          due_day: existing.due_day ?? row.due_day,
          credit_limit: existing.credit_limit ?? row.credit_limit,
        })
        .eq('id', existing.id)
      out.push({ appId: existing.id, p, isCard })
    } else {
      const name = `${conn.institution ?? ''} ${p.marketingName || p.name}`.trim()
      const { data, error } = await db.from('accounts').insert({ ...row, name, color: isCard ? '#7c3aed' : '#2563eb' }).select('id').single()
      if (error) throw error
      out.push({ appId: data.id, p, isCard })
    }
  }
  return out
}

// ---------------------------------------------------------------------
// Transações
// ---------------------------------------------------------------------
const BILL_PAYMENT = /pagamento.{0,12}fatura|pgto.{0,6}fatura|pag\.? fatura|credit card payment/i

async function syncConnection(
  db: SupabaseClient,
  key: string,
  conn: { id: string; item_id: string; household_id: string; user_id: string; institution: string | null; import_from: string | null; last_sync_at: string | null },
  who: string
) {
  const item = await pget<PItem>(key, `/items/${conn.item_id}`)
  const accounts = await upsertAccounts(db, key, conn)

  // Busca a partir da data de corte; depois da 1ª vez, só os últimos 10 dias (o banco às vezes lança atrasado)
  const cut = conn.import_from ?? ymd(new Date())
  const recent = conn.last_sync_at ? ymd(new Date(new Date(conn.last_sync_at).getTime() - 10 * 86400000)) : cut
  const from = recent > cut ? recent : cut

  const [{ data: rules }, { data: cats }] = await Promise.all([
    db.from('category_rules').select('pattern, category_id, priority').eq('household_id', conn.household_id).order('priority', { ascending: false }),
    db.from('categories').select('id, name').eq('household_id', conn.household_id),
  ])

  let imported = 0
  let ignored = 0
  for (const acc of accounts) {
    const txs: PTransaction[] = []
    // GET /v2/transactions com paginação por cursor: a resposta traz `next` com o `after` da próxima página
    const base = `/v2/transactions?accountId=${acc.p.id}&dateFrom=${from}`
    let after: string | null = null
    for (let guard = 0; guard < 100; guard++) {
      const r: { results: PTransaction[]; next?: string | null } = await pget(
        key,
        after ? `${base}&after=${encodeURIComponent(after)}` : base
      )
      txs.push(...(r.results ?? []))
      if (!r.next) break
      const qs = r.next.includes('?') ? r.next.slice(r.next.indexOf('?') + 1) : r.next
      const nextAfter = new URLSearchParams(qs).get('after')
      if (!nextAfter || nextAfter === after) break
      after = nextAfter
    }
    // Só transações já confirmadas pelo banco (as pendentes mudam de código quando confirmam)
    const posted = txs.filter(t => t.status !== 'PENDING' && t.date.slice(0, 10) >= cut)
    if (posted.length === 0) continue

    // Não importa de novo o que já existe (inclusive os ignorados)
    const known = new Set<string>()
    const ids = posted.map(t => t.id)
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await db
        .from('transactions')
        .select('external_id')
        .eq('household_id', conn.household_id)
        .in('external_id', ids.slice(i, i + 200))
      for (const r of data ?? []) known.add(r.external_id)
    }

    const rows = posted
      .filter(t => !known.has(t.id))
      .map(t => {
        const text = `${t.description} ${t.category ?? ''}`
        const isBillPayment = BILL_PAYMENT.test(text) || t.operationType === 'PAGAMENTO_FATURA'
        // Cartão: valor positivo = compra; negativo = estorno/pagamento. Conta: DEBIT = saída
        const type = acc.isCard ? (t.amount > 0 ? 'expense' : 'income') : t.type === 'DEBIT' ? 'expense' : 'income'
        const rule = (rules ?? []).find(r => t.description.toLowerCase().includes(String(r.pattern).toLowerCase()))
        const cat = rule ? (cats ?? []).find(c => c.id === rule.category_id) : null
        const inst = t.creditCardMetadata
        // Pagamento da fatura dentro do próprio cartão não é gasto: entra já ignorado
        const status = acc.isCard && isBillPayment ? 'ignored' : 'pending_review'
        if (status === 'ignored') ignored++
        return {
          household_id: conn.household_id,
          account_id: acc.appId,
          description: t.description,
          amount: Math.abs(Number(t.amount) || 0),
          type,
          date: t.date.slice(0, 10),
          category_id: cat?.id ?? null,
          category: cat?.name ?? null,
          payment_method: acc.isCard ? 'Crédito' : /pix/i.test(text) ? 'Pix' : 'Débito',
          installment_current: inst?.totalInstallments && inst.totalInstallments > 1 ? inst.installmentNumber ?? null : null,
          installment_total: inst?.totalInstallments && inst.totalInstallments > 1 ? inst.totalInstallments : null,
          created_by: who,
          created_by_user_id: conn.user_id,
          source: 'open_finance',
          external_id: t.id,
          status,
          notes: !acc.isCard && isBillPayment ? 'Parece pagamento de fatura de cartão' : null,
        }
      })

    // Parcela 2 em diante que o app já criou (ao confirmar a 1ª): não importa de novo,
    // só marca a parcela do app com o código do banco para não voltar a aparecer
    const toInsert: typeof rows = []
    for (const r of rows) {
      if (r.installment_current && r.installment_current > 1 && r.installment_total) {
        const { data: planned } = await db
          .from('transactions')
          .select('id, amount')
          .eq('account_id', acc.appId)
          .eq('installment_current', r.installment_current)
          .eq('installment_total', r.installment_total)
          .is('external_id', null)
          .neq('status', 'ignored')
          .not('installment_group_id', 'is', null)
        const match = (planned ?? []).find(p => Math.abs(Number(p.amount) - r.amount) < 0.01)
        if (match) {
          await db.from('transactions').update({ external_id: r.external_id }).eq('id', match.id)
          continue
        }
      }
      toInsert.push(r)
    }
    rows.length = 0
    rows.push(...toInsert)

    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await db.from('transactions').insert(rows.slice(i, i + 200))
      if (error) throw error
    }
    imported += rows.length

    // Saldo: ajusta o saldo inicial para o saldo do app bater com o saldo do banco hoje.
    // Conta todos os lançamentos ligados à conta, inclusive os ignorados: ignorar tira dos gastos
    // e receitas (fatura paga, caixinha, transferência), mas o dinheiro saiu ou entrou de verdade.
    if (!acc.isCard && typeof acc.p.balance === 'number') {
      const { data: linked } = await db
        .from('transactions')
        .select('amount, type, date')
        .eq('account_id', acc.appId)
        .lte('date', ymd(new Date()))
      const net = (linked ?? []).reduce(
        (s, t) => s + (t.type === 'income' ? 1 : -1) * (Number(t.amount) || 0),
        0
      )
      await db.from('accounts').update({ initial_balance: Math.round((acc.p.balance - net) * 100) / 100 }).eq('id', acc.appId)
    }
  }

  await db
    .from('bank_connections')
    .update({ last_sync_at: new Date().toISOString(), status: item.status, last_error: null, updated_at: new Date().toISOString() })
    .eq('id', conn.id)
  return { imported: imported - ignored, ignored }
}

type Conn = Parameters<typeof syncConnection>[2]

// Sincroniza várias conexões; um banco com erro não impede os outros
async function syncMany(db: SupabaseClient, key: string, conns: Conn[], who: string) {
  let imported = 0
  let ignored = 0
  const errors: string[] = []
  for (const c of conns) {
    try {
      const r = await syncConnection(db, key, c, who)
      imported += r.imported
      ignored += r.ignored
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      errors.push(`${c.institution ?? c.item_id}: ${msg}`)
      await db.from('bank_connections').update({ last_error: msg.slice(0, 500) }).eq('id', c.id)
    }
  }
  return { imported, ignored, errors }
}

// Agendamento: todas as conexões, agrupadas por pessoa
async function cronSync(db: SupabaseClient) {
  const { data: conns } = await db.from('bank_connections').select('*').eq('provider', 'pluggy')
  const byUser = new Map<string, Conn[]>()
  for (const c of conns ?? []) byUser.set(c.user_id, [...(byUser.get(c.user_id) ?? []), c])

  const out = { people: 0, imported: 0, ignored: 0, errors: [] as string[] }
  for (const [userId, list] of byUser) {
    const { data: u } = await db.auth.admin.getUserById(userId)
    const email = u?.user?.email
    const creds = email ? credsFor(email) : null
    if (!creds) {
      const msg = 'Chave do Meu Pluggy não encontrada nos segredos para esta pessoa.'
      out.errors.push(msg)
      await db.from('bank_connections').update({ last_error: msg }).in('id', list.map(c => c.id))
      continue
    }
    const { data: prof } = await db.from('profiles').select('display_name').eq('user_id', userId).maybeSingle()
    try {
      const r = await syncMany(db, await pluggyKey(creds), list, prof?.display_name || email!)
      out.people++
      out.imported += r.imported
      out.ignored += r.ignored
      out.errors.push(...r.errors)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      out.errors.push(msg)
      await db.from('bank_connections').update({ last_error: msg.slice(0, 500) }).in('id', list.map(c => c.id))
    }
  }
  return out
}

// ---------------------------------------------------------------------
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const url = Deno.env.get('SUPABASE_URL')!

    // Chamada do agendamento (não tem usuário logado): exige o segredo próprio
    const cronHeader = req.headers.get('x-cron-secret')
    if (cronHeader !== null) {
      const secret = Deno.env.get('SYNC_CRON_SECRET')
      if (!secret || cronHeader !== secret) return json({ error: 'Não autorizado.' }, 401)
      const r = await cronSync(createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!))
      console.log('Sincronização agendada:', JSON.stringify({ ...r, errors: r.errors.length }))
      return json({ ok: r.errors.length === 0, ...r })
    }

    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const {
      data: { user },
    } = await userClient.auth.getUser()
    if (!user?.email) return json({ error: 'Faça login de novo.' }, 401)

    const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const body = await req.json().catch(() => ({}))
    const creds = credsFor(user.email)

    if (body.action === 'status') return json({ configured: !!creds })
    if (!creds) return json({ error: 'Sua chave do Meu Pluggy não está cadastrada nos segredos do Supabase.' }, 403)

    // Lar de quem chamou
    const { data: prof } = await db.from('profiles').select('household_id, display_name').eq('user_id', user.id).maybeSingle()
    const { data: member } = await db
      .from('household_members')
      .select('household_id')
      .eq('user_id', user.id)
      .eq('household_id', prof?.household_id ?? '00000000-0000-0000-0000-000000000000')
      .maybeSingle()
    const householdId = member?.household_id
    if (!householdId) return json({ error: 'Lar não encontrado.' }, 403)
    const who = prof?.display_name || user.email

    const key = await pluggyKey(creds)

    if (body.action === 'link') {
      const itemId = String(body.itemId ?? '').trim()
      if (!/^[0-9a-f-]{20,}$/i.test(itemId)) return json({ error: 'Item ID inválido.' }, 400)
      const item = await pget<PItem>(key, `/items/${itemId}`)
      const importFrom = /^\d{4}-\d{2}-\d{2}$/.test(body.importFrom ?? '') ? body.importFrom : ymd(new Date())
      const { data: conn, error } = await db
        .from('bank_connections')
        .upsert(
          {
            household_id: householdId,
            user_id: user.id,
            provider: 'pluggy',
            item_id: itemId,
            institution: item.connector?.name ?? null,
            status: item.status,
            import_from: importFrom,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,provider,item_id' }
        )
        .select('*')
        .single()
      if (error) throw error
      const accounts = await upsertAccounts(db, key, conn)
      return json({ ok: true, institution: conn.institution, accounts: accounts.length })
    }

    if (body.action === 'sync') {
      let q = db.from('bank_connections').select('*').eq('user_id', user.id).eq('household_id', householdId)
      if (body.connectionId) q = q.eq('id', body.connectionId)
      const { data: conns } = await q
      const r = await syncMany(db, key, conns ?? [], who)
      return json({ ok: r.errors.length === 0, ...r })
    }

    return json({ error: 'Ação desconhecida.' }, 400)
  } catch (e) {
    console.error(e)
    return json({ error: e instanceof Error ? e.message : String(e) }, 500)
  }
})
