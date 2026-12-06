-- =====================================================================
-- FASE 1 / SCRIPT 01: LARES, MEMBROS, CONVITES E PERFIS
--
-- Só ACRESCENTA: cria tabelas e funções novas e liga os dois usuários
-- ao lar onde os dados já estão (11111111-1111-1111-1111-111111111111).
-- Nenhum lançamento é alterado, movido ou apagado.
--
-- Roda dentro de uma transação: se qualquer conferência falhar,
-- NADA é gravado (rollback automático). Pode rodar de novo com segurança.
-- =====================================================================

begin;

-- Foto "antes" dos lançamentos, para a conferência no final
create temp table _antes on commit drop as
  select count(*) as n, coalesce(sum(amount), 0) as s from public.transactions;

-- ---------------------------------------------------------------------
-- Lar atual: garante que existe e define o Vinicius como dono
-- ---------------------------------------------------------------------
insert into public.households (id, name)
values ('11111111-1111-1111-1111-111111111111', 'Nosso Lar')
on conflict (id) do nothing;

update public.households
set created_by = (select id from auth.users
                  where raw_user_meta_data->>'full_name' = 'Vinicius' limit 1)
where id = '11111111-1111-1111-1111-111111111111' and created_by is null;

-- ---------------------------------------------------------------------
-- Função genérica de updated_at
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Membros do lar
-- ---------------------------------------------------------------------
create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  role         text not null default 'member' check (role in ('owner', 'member')),
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index if not exists household_members_user_idx on public.household_members(user_id);

insert into public.household_members (household_id, user_id, role)
select '11111111-1111-1111-1111-111111111111', id,
       case when raw_user_meta_data->>'full_name' = 'Vinicius' then 'owner' else 'member' end
from auth.users
where raw_user_meta_data->>'full_name' in ('Vinicius', 'Katy')
on conflict do nothing;

-- ---------------------------------------------------------------------
-- Convites
-- ---------------------------------------------------------------------
create table if not exists public.household_invites (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  code         text not null unique,
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days',
  used_by      uuid references auth.users(id) on delete set null,
  used_at      timestamptz
);

-- ---------------------------------------------------------------------
-- Perfis (preferências pessoais, uma linha por usuário)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  user_id                uuid primary key references auth.users(id) on delete cascade,
  household_id           uuid references public.households(id) on delete set null,
  display_name           text,
  avatar_emoji           text,
  avatar_color           text,
  theme                  text not null default 'system' check (theme in ('light', 'dark', 'system')),
  hide_values_default    boolean not null default true,
  default_payment_method text,
  default_account_id     uuid,
  month_start_day        integer not null default 1 check (month_start_day between 1 and 28),
  remind_after_days      integer not null default 3 check (remind_after_days between 0 and 60),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

insert into public.profiles (user_id, household_id, display_name)
select u.id, m.household_id, u.raw_user_meta_data->>'full_name'
from auth.users u
left join public.household_members m on m.user_id = u.id
on conflict (user_id) do nothing;

-- Perfil criado automaticamente para quem se cadastrar daqui para frente
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, display_name)
  values (new.id, new.raw_user_meta_data->>'full_name')
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Funções de acesso (usadas pelas regras de RLS)
-- ---------------------------------------------------------------------
create or replace function public.is_household_member(hid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.household_members
                 where household_id = hid and user_id = auth.uid());
$$;

create or replace function public.is_household_owner(hid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.household_members
                 where household_id = hid and user_id = auth.uid() and role = 'owner');
$$;

-- Criar um lar novo (para outros casais): quem chama vira dono
create or replace function public.create_household(p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;

  insert into public.households (name, created_by)
  values (coalesce(nullif(trim(p_name), ''), 'Meu Lar'), auth.uid())
  returning id into v_id;

  insert into public.household_members (household_id, user_id, role)
  values (v_id, auth.uid(), 'owner');

  insert into public.profiles (user_id, household_id) values (auth.uid(), v_id)
  on conflict (user_id) do update set household_id = excluded.household_id;

  -- Categorias iniciais
  insert into public.categories (name, icon, budget_limit, type, household_id) values
    ('Alimentação', '🍎', 0, 'expense', v_id),
    ('Moradia',     '🏠', 0, 'expense', v_id),
    ('Transporte',  '🚗', 0, 'expense', v_id),
    ('Saúde',       '🏥', 0, 'expense', v_id),
    ('Lazer',       '🎬', 0, 'expense', v_id),
    ('Salário',     '💰', 0, 'income',  v_id),
    ('Investimentos','📈', 0, 'investment', v_id);

  return v_id;
end $$;

-- Gerar convite (só o dono do lar)
create or replace function public.create_household_invite(p_household_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if not public.is_household_owner(p_household_id) then
    raise exception 'Só o dono do lar pode convidar';
  end if;
  v_code := upper(substr(md5(gen_random_uuid()::text), 1, 8));
  insert into public.household_invites (household_id, code, created_by)
  values (p_household_id, v_code, auth.uid());
  return v_code;
end $$;

-- Aceitar convite: entra no lar como membro
create or replace function public.accept_household_invite(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_inv public.household_invites%rowtype;
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;

  select * into v_inv from public.household_invites
  where code = upper(trim(p_code)) and used_at is null and expires_at > now()
  for update;

  if not found then raise exception 'Convite inválido ou expirado'; end if;

  insert into public.household_members (household_id, user_id, role)
  values (v_inv.household_id, auth.uid(), 'member')
  on conflict do nothing;

  update public.household_invites set used_by = auth.uid(), used_at = now()
  where id = v_inv.id;

  insert into public.profiles (user_id, household_id) values (auth.uid(), v_inv.household_id)
  on conflict (user_id) do update set household_id = excluded.household_id;

  return v_inv.household_id;
end $$;

revoke all on function public.create_household(text)          from public, anon;
revoke all on function public.create_household_invite(uuid)   from public, anon;
revoke all on function public.accept_household_invite(text)   from public, anon;
grant execute on function public.create_household(text)        to authenticated;
grant execute on function public.create_household_invite(uuid) to authenticated;
grant execute on function public.accept_household_invite(text) to authenticated;
grant execute on function public.is_household_member(uuid)     to authenticated;
grant execute on function public.is_household_owner(uuid)      to authenticated;

-- ---------------------------------------------------------------------
-- Regras de acesso das tabelas NOVAS (as antigas ficam para o script 03)
-- ---------------------------------------------------------------------
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;
alter table public.profiles          enable row level security;

drop policy if exists "membros_ver" on public.household_members;
create policy "membros_ver" on public.household_members for select to authenticated
  using (user_id = auth.uid() or public.is_household_member(household_id));

drop policy if exists "membros_remover" on public.household_members;
create policy "membros_remover" on public.household_members for delete to authenticated
  using ((public.is_household_owner(household_id) and user_id <> auth.uid())
         or (user_id = auth.uid() and role <> 'owner'));

drop policy if exists "convites_dono" on public.household_invites;
create policy "convites_dono" on public.household_invites for select to authenticated
  using (public.is_household_owner(household_id));

drop policy if exists "convites_dono_apagar" on public.household_invites;
create policy "convites_dono_apagar" on public.household_invites for delete to authenticated
  using (public.is_household_owner(household_id));

drop policy if exists "perfis_ver" on public.profiles;
create policy "perfis_ver" on public.profiles for select to authenticated
  using (user_id = auth.uid() or public.is_household_member(household_id));

drop policy if exists "perfis_inserir" on public.profiles;
create policy "perfis_inserir" on public.profiles for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "perfis_editar" on public.profiles;
create policy "perfis_editar" on public.profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Membros passam a enxergar o próprio lar (soma-se à regra antiga)
drop policy if exists "lar_membros_ver" on public.households;
create policy "lar_membros_ver" on public.households for select to authenticated
  using (public.is_household_member(id));

drop policy if exists "lar_dono_editar" on public.households;
create policy "lar_dono_editar" on public.households for update to authenticated
  using (public.is_household_owner(id)) with check (public.is_household_owner(id));

-- ---------------------------------------------------------------------
-- Conferências (qualquer falha desfaz o script inteiro)
-- ---------------------------------------------------------------------
do $$
declare v_membros int; v_ok boolean;
begin
  select count(*) into v_membros from public.household_members
  where household_id = '11111111-1111-1111-1111-111111111111';
  if v_membros <> 2 then
    raise exception 'Esperava 2 membros no lar, encontrei %', v_membros;
  end if;

  select (select n from _antes) = count(*) and (select s from _antes) = coalesce(sum(amount), 0)
  into v_ok from public.transactions;
  if not v_ok then raise exception 'Lançamentos mudaram durante o script'; end if;
end $$;

commit;

-- Resultado para conferir
select 'membros do lar' as item, count(*)::text as valor from public.household_members
union all select 'perfis', count(*)::text from public.profiles
union all select 'lançamentos', count(*)::text from public.transactions
union all select 'soma dos lançamentos', sum(amount)::text from public.transactions;
