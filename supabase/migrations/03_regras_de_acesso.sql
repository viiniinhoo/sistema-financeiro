-- =====================================================================
-- FASE 1 / SCRIPT 03: REGRAS DE ACESSO (SEGURANÇA)
--
-- Hoje as tabelas têm regras "Anon Full Access ... USING (true)": qualquer
-- pessoa com o endereço do app consegue ler e alterar TODOS os dados,
-- mesmo sem login. Este script troca essas regras por:
--   "só usuários logados, e só os dados do lar de que são membros".
--
-- Não mexe em nenhum dado: só nas regras de acesso.
-- Pré-requisito: scripts 01 e 02 já rodados, e o app testado depois deles.
-- Se algo der errado depois, rode 03b_reverter_regras.sql.
-- =====================================================================

begin;

-- Trava de segurança: os dois usuários precisam ser membros do lar atual
do $$
begin
  if (select count(*) from public.household_members
      where household_id = '11111111-1111-1111-1111-111111111111') < 2 then
    raise exception 'Membros do lar não encontrados: rode o script 01 antes';
  end if;
  if (select count(*) from public.subscriptions where household_id is null) > 0 then
    raise exception 'Assinaturas sem lar: rode o script 02 antes';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Remove as regras antigas (abertas)
-- ---------------------------------------------------------------------
drop policy if exists "Anon Full Access Categories" on public.categories;
drop policy if exists "Users can interact with categories in their household" on public.categories;
drop policy if exists "Anon Full Access Bills" on public.fixed_bills;
drop policy if exists "Users can interact with fixed_bills in their household" on public.fixed_bills;
drop policy if exists "Anon Full Access Goals" on public.goals;
drop policy if exists "Permitir acesso total para membros da mesma household" on public.goals;
drop policy if exists "Users can interact with goals in their household" on public.goals;
drop policy if exists "Anon Full Access Transactions" on public.transactions;
drop policy if exists "Users can interact with transactions in their household" on public.transactions;
drop policy if exists "Usuários podem gerenciar suas próprias assinaturas" on public.subscriptions;
drop policy if exists "Users can view their own household data" on public.households;

-- ---------------------------------------------------------------------
-- Regras novas: membro do lar, logado
-- ---------------------------------------------------------------------
drop policy if exists "lar_acesso" on public.transactions;
create policy "lar_acesso" on public.transactions for all to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

drop policy if exists "lar_acesso" on public.categories;
create policy "lar_acesso" on public.categories for all to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

drop policy if exists "lar_acesso" on public.fixed_bills;
create policy "lar_acesso" on public.fixed_bills for all to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

drop policy if exists "lar_acesso" on public.subscriptions;
create policy "lar_acesso" on public.subscriptions for all to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

drop policy if exists "lar_acesso" on public.goals;
create policy "lar_acesso" on public.goals for all to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

-- households: "lar_membros_ver" e "lar_dono_editar" já criadas no script 01

-- Garante RLS ligado em tudo
alter table public.transactions  enable row level security;
alter table public.categories    enable row level security;
alter table public.fixed_bills   enable row level security;
alter table public.subscriptions enable row level security;
alter table public.goals         enable row level security;
alter table public.households    enable row level security;

commit;

-- Resultado: lista de regras em vigor
select tablename as tabela, policyname as regra, cmd as comando, roles
from pg_policies where schemaname = 'public'
order by tablename, policyname;
