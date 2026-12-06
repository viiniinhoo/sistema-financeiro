-- =====================================================================
-- FASE 1 / SCRIPT 02: CONTAS, CARTÕES, RECORRENTES E BASE DO OPEN FINANCE
--
-- Só ACRESCENTA:
--   - tabelas novas: bank_connections, accounts, recurring_items, category_rules
--   - colunas novas (todas opcionais) em transactions, categories, subscriptions
--   - copia contas fixas e assinaturas para recurring_items
--     (fixed_bills e subscriptions continuam intactas)
--   - preenche as colunas novas dos lançamentos existentes
--     (quem cadastrou, origem, vínculo com o recorrente)
-- Nenhum lançamento é apagado e nenhum valor/data/descrição é alterado.
--
-- Pré-requisito: script 01 já rodado.
-- Roda dentro de uma transação, com conferência no final.
-- =====================================================================

begin;

create temp table _antes on commit drop as
  select count(*) as n, coalesce(sum(amount), 0) as s,
         count(*) filter (where type = 'income')     as n_in,
         count(*) filter (where type = 'expense')    as n_ex,
         count(*) filter (where type = 'investment') as n_iv
  from public.transactions;

-- ---------------------------------------------------------------------
-- Conexões bancárias (Open Finance / Meu Pluggy). As chaves NÃO ficam aqui.
-- ---------------------------------------------------------------------
create table if not exists public.bank_connections (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  provider      text not null default 'pluggy',
  item_id       text not null,
  institution   text,
  status        text,
  last_sync_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, provider, item_id)
);

-- ---------------------------------------------------------------------
-- Contas e cartões
-- ---------------------------------------------------------------------
create table if not exists public.accounts (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households(id) on delete cascade,
  owner_user_id   uuid references auth.users(id) on delete set null,
  name            text not null,
  type            text not null default 'checking'
                  check (type in ('checking', 'savings', 'credit_card', 'cash', 'investment')),
  institution     text,
  color           text,
  icon            text,
  initial_balance numeric not null default 0,
  credit_limit    numeric,
  closing_day     integer check (closing_day between 1 and 31),
  due_day         integer check (due_day between 1 and 31),
  is_archived     boolean not null default false,
  external_id     text,
  connection_id   uuid references public.bank_connections(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index if not exists accounts_external_uq
  on public.accounts(household_id, external_id) where external_id is not null;

-- Conta padrão do perfil (coluna criada no script 01)
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_default_account_fk') then
    alter table public.profiles
      add constraint profiles_default_account_fk
      foreign key (default_account_id) references public.accounts(id) on delete set null;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Recorrentes (une contas fixas e assinaturas)
-- ---------------------------------------------------------------------
create table if not exists public.recurring_items (
  id                 uuid primary key default gen_random_uuid(),
  household_id       uuid not null references public.households(id) on delete cascade,
  kind               text not null check (kind in ('bill', 'subscription')),
  name               text not null,
  amount             numeric not null,
  day                integer not null default 1 check (day between 1 and 31),
  category_id        uuid references public.categories(id) on delete set null,
  category           text,
  account_id         uuid references public.accounts(id) on delete set null,
  payment_method     text,
  icon               text,
  is_active          boolean not null default true,
  auto_post          boolean not null default false,
  created_by_user_id uuid references auth.users(id) on delete set null,
  legacy_source      text,
  legacy_id          uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index if not exists recurring_items_legacy_uq
  on public.recurring_items(legacy_source, legacy_id) where legacy_id is not null;

-- ---------------------------------------------------------------------
-- Regras automáticas de categoria
-- ---------------------------------------------------------------------
create table if not exists public.category_rules (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  pattern        text not null,
  category_id    uuid not null references public.categories(id) on delete cascade,
  payment_method text,
  account_id     uuid references public.accounts(id) on delete set null,
  priority       integer not null default 0,
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Colunas novas nas tabelas existentes (todas opcionais / com padrão)
-- ---------------------------------------------------------------------
alter table public.categories
  add column if not exists color       text,
  add column if not exists sort_order  integer,
  add column if not exists is_archived boolean not null default false;

alter table public.subscriptions
  add column if not exists household_id uuid references public.households(id) on delete cascade;

alter table public.transactions
  add column if not exists account_id         uuid references public.accounts(id) on delete set null,
  add column if not exists created_by_user_id uuid references auth.users(id) on delete set null,
  add column if not exists source             text not null default 'manual'
        check (source in ('manual', 'recurring', 'import', 'open_finance')),
  add column if not exists external_id        text,
  add column if not exists status             text not null default 'confirmed'
        check (status in ('confirmed', 'pending_review')),
  add column if not exists recurring_item_id  uuid references public.recurring_items(id) on delete set null,
  add column if not exists notes              text,
  add column if not exists updated_at         timestamptz not null default now();

create unique index if not exists transactions_external_uq
  on public.transactions(household_id, external_id) where external_id is not null;
create index if not exists transactions_household_date_idx
  on public.transactions(household_id, date desc);
create index if not exists transactions_group_idx
  on public.transactions(installment_group_id) where installment_group_id is not null;

-- updated_at automático
drop trigger if exists transactions_updated_at on public.transactions;
create trigger transactions_updated_at before update on public.transactions
  for each row execute function public.set_updated_at();
drop trigger if exists accounts_updated_at on public.accounts;
create trigger accounts_updated_at before update on public.accounts
  for each row execute function public.set_updated_at();
drop trigger if exists recurring_items_updated_at on public.recurring_items;
create trigger recurring_items_updated_at before update on public.recurring_items
  for each row execute function public.set_updated_at();
drop trigger if exists bank_connections_updated_at on public.bank_connections;
create trigger bank_connections_updated_at before update on public.bank_connections
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Preenchimento dos dados existentes
-- ---------------------------------------------------------------------

-- Assinaturas passam a pertencer ao lar de quem as criou
update public.subscriptions s
set household_id = m.household_id
from public.household_members m
where s.household_id is null and m.user_id = s.user_id;

-- Copia contas fixas -> recorrentes
insert into public.recurring_items
  (household_id, kind, name, amount, day, category, category_id, is_active, auto_post,
   legacy_source, legacy_id, created_at)
select f.household_id, 'bill', f.name, f.amount, coalesce(f.due_day, 1), f.category,
       (select c.id from public.categories c
        where c.household_id = f.household_id and lower(c.name) = lower(f.category) limit 1),
       true, false, 'fixed_bills', f.id, f.created_at
from public.fixed_bills f
where f.household_id is not null
on conflict do nothing;

-- Copia assinaturas -> recorrentes (lançadas sozinhas todo mês, como hoje)
insert into public.recurring_items
  (household_id, kind, name, amount, day, category, category_id, icon, is_active, auto_post,
   payment_method, created_by_user_id, legacy_source, legacy_id, created_at)
select s.household_id, 'subscription', s.name, s.amount, s.billing_day, s.category,
       (select c.id from public.categories c
        where c.household_id = s.household_id and lower(c.name) = lower(s.category) limit 1),
       s.icon, coalesce(s.is_active, true), true, 'Crédito', s.user_id,
       'subscriptions', s.id, s.created_at
from public.subscriptions s
where s.household_id is not null
on conflict do nothing;

-- Quem cadastrou (nome -> id do usuário), só onde ainda está vazio
update public.transactions t
set created_by_user_id = p.user_id
from public.profiles p
where t.created_by_user_id is null
  and t.created_by is not null
  and p.display_name is not null
  and lower(split_part(trim(t.created_by), ' ', 1)) = lower(split_part(trim(p.display_name), ' ', 1))
  and p.household_id = t.household_id;

-- Lançamentos gerados por assinatura: origem + vínculo com o recorrente
update public.transactions t
set source = 'recurring',
    recurring_item_id = r.id
from public.recurring_items r
where t.created_by = 'Assinatura'
  and t.recurring_item_id is null
  and r.kind = 'subscription'
  and r.household_id = t.household_id
  and lower(trim(r.name)) = lower(trim(t.description));

update public.transactions
set source = 'recurring'
where created_by = 'Assinatura' and source = 'manual';

-- Contas fixas marcadas como pagas (criadas sem autor, com o nome da conta)
update public.transactions t
set source = 'recurring',
    recurring_item_id = r.id
from public.recurring_items r
where t.created_by is null
  and t.recurring_item_id is null
  and r.kind = 'bill'
  and r.household_id = t.household_id
  and lower(trim(r.name)) = lower(trim(t.description));

-- ---------------------------------------------------------------------
-- Regras de acesso das tabelas NOVAS (por lar)
-- ---------------------------------------------------------------------
alter table public.accounts         enable row level security;
alter table public.recurring_items  enable row level security;
alter table public.category_rules   enable row level security;
alter table public.bank_connections enable row level security;

drop policy if exists "lar_acesso" on public.accounts;
create policy "lar_acesso" on public.accounts for all to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

drop policy if exists "lar_acesso" on public.recurring_items;
create policy "lar_acesso" on public.recurring_items for all to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

drop policy if exists "lar_acesso" on public.category_rules;
create policy "lar_acesso" on public.category_rules for all to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

-- Conexões bancárias: o lar vê que existe; só o dono da conexão mexe
drop policy if exists "conexoes_ver" on public.bank_connections;
create policy "conexoes_ver" on public.bank_connections for select to authenticated
  using (public.is_household_member(household_id));
drop policy if exists "conexoes_dono" on public.bank_connections;
create policy "conexoes_dono" on public.bank_connections for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_household_member(household_id));

-- ---------------------------------------------------------------------
-- Conferência final (qualquer diferença desfaz tudo)
-- ---------------------------------------------------------------------
do $$
declare a record; d record;
begin
  select * into a from _antes;
  select count(*) as n, coalesce(sum(amount), 0) as s,
         count(*) filter (where type = 'income')     as n_in,
         count(*) filter (where type = 'expense')    as n_ex,
         count(*) filter (where type = 'investment') as n_iv
  into d from public.transactions;

  if (a.n, a.s, a.n_in, a.n_ex, a.n_iv) is distinct from (d.n, d.s, d.n_in, d.n_ex, d.n_iv) then
    raise exception 'Lançamentos mudaram: antes % / depois %', a, d;
  end if;

  if (select count(*) from public.subscriptions where household_id is null) > 0 then
    raise exception 'Há assinaturas sem lar depois do preenchimento';
  end if;
end $$;

commit;

-- Resultado para conferir
select 'lançamentos' as item, count(*)::text as valor from public.transactions
union all select 'soma dos lançamentos', sum(amount)::text from public.transactions
union all select 'recorrentes copiados (contas fixas)', count(*)::text from public.recurring_items where kind = 'bill'
union all select 'recorrentes copiados (assinaturas)',  count(*)::text from public.recurring_items where kind = 'subscription'
union all select 'lançamentos com autor identificado', count(*)::text from public.transactions where created_by_user_id is not null
union all select 'lançamentos de recorrentes', count(*)::text from public.transactions where source = 'recurring'
union all select 'lançamentos ligados a um recorrente', count(*)::text from public.transactions where recurring_item_id is not null;
