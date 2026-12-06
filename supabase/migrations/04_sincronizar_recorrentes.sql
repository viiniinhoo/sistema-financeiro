-- =====================================================================
-- FASE 2 / SCRIPT 04: SINCRONIZAR RECORRENTES NA VIRADA DO APP
--
-- Rodar UMA vez, logo depois de publicar a versão da Fase 2.
-- Entre o script 02 e a publicação, o app antigo continuou gravando contas fixas
-- e assinaturas nas tabelas antigas (fixed_bills / subscriptions). Este script
-- traz para recurring_items o que foi criado ou alterado nesse intervalo
-- e liga os lançamentos novos ao recorrente. A partir da Fase 2 o app só usa
-- recurring_items; as tabelas antigas ficam guardadas, sem uso.
--
-- Só acrescenta/atualiza recorrentes e preenche vínculos: não apaga nada.
-- =====================================================================

begin;

create temp table _antes on commit drop as
  select count(*) as n, coalesce(sum(amount), 0) as s from public.transactions;

-- Assinaturas novas criadas pelo app antigo sem lar
update public.subscriptions s
set household_id = m.household_id
from public.household_members m
where s.household_id is null and m.user_id = s.user_id;

-- Contas fixas: novas entram, existentes recebem nome/valor/dia atualizados
insert into public.recurring_items
  (household_id, kind, name, amount, day, category, category_id, is_active, auto_post,
   legacy_source, legacy_id, created_at)
select f.household_id, 'bill', f.name, f.amount, coalesce(f.due_day, 1), f.category,
       (select c.id from public.categories c
        where c.household_id = f.household_id and lower(c.name) = lower(f.category) limit 1),
       true, false, 'fixed_bills', f.id, f.created_at
from public.fixed_bills f
where f.household_id is not null
on conflict (legacy_source, legacy_id) where legacy_id is not null
do update set name = excluded.name, amount = excluded.amount, day = excluded.day,
              category = excluded.category, category_id = excluded.category_id;

-- Assinaturas: idem (inclui ativar/desativar)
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
on conflict (legacy_source, legacy_id) where legacy_id is not null
do update set name = excluded.name, amount = excluded.amount, day = excluded.day,
              category = excluded.category, category_id = excluded.category_id,
              icon = excluded.icon, is_active = excluded.is_active;

-- Recorrentes cuja origem foi apagada no app antigo: desativa (não apaga)
update public.recurring_items r
set is_active = false
where r.legacy_source = 'fixed_bills'
  and not exists (select 1 from public.fixed_bills f where f.id = r.legacy_id);
update public.recurring_items r
set is_active = false
where r.legacy_source = 'subscriptions'
  and not exists (select 1 from public.subscriptions s where s.id = r.legacy_id);

-- Autor e vínculo dos lançamentos criados nesse intervalo
update public.transactions t
set created_by_user_id = p.user_id
from public.profiles p
where t.created_by_user_id is null
  and t.created_by is not null
  and p.display_name is not null
  and lower(split_part(trim(t.created_by), ' ', 1)) = lower(split_part(trim(p.display_name), ' ', 1))
  and p.household_id = t.household_id;

update public.transactions t
set source = 'recurring', recurring_item_id = r.id
from public.recurring_items r
where t.created_by = 'Assinatura' and t.recurring_item_id is null
  and r.kind = 'subscription' and r.household_id = t.household_id
  and lower(trim(r.name)) = lower(trim(t.description));

update public.transactions t
set source = 'recurring', recurring_item_id = r.id
from public.recurring_items r
where t.created_by is null and t.recurring_item_id is null
  and r.kind = 'bill' and r.household_id = t.household_id
  and lower(trim(r.name)) = lower(trim(t.description));

do $$
declare v_ok boolean;
begin
  select (select n from _antes) = count(*) and (select s from _antes) = coalesce(sum(amount), 0)
  into v_ok from public.transactions;
  if not v_ok then raise exception 'Lançamentos mudaram durante o script'; end if;
end $$;

commit;

select kind as tipo, count(*) filter (where is_active) as ativos, count(*) as total
from public.recurring_items group by kind;
