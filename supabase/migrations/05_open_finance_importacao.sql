-- =====================================================================
-- FASE 5 / SCRIPT 05: AJUSTES PARA A IMPORTAÇÃO DO OPEN FINANCE
--
-- Só ACRESCENTA:
--   - bank_connections.import_from: data de corte (importa só a partir dela,
--     para não duplicar o que já foi lançado à mão)
--   - bank_connections.last_error: último erro da sincronização
--   - transactions.status ganha o valor 'ignored' (importado marcado como
--     duplicado ou pagamento de fatura: fica guardado, mas fora das contas,
--     e não volta a ser importado)
-- Nenhum lançamento é apagado e nenhum valor/data/descrição é alterado.
-- Roda dentro de uma transação, com conferência no final.
-- =====================================================================

begin;

create temp table _antes on commit drop as
  select count(*) as n, coalesce(sum(amount), 0) as s from public.transactions;

alter table public.bank_connections
  add column if not exists import_from date,
  add column if not exists last_error  text;

-- Troca a regra do status por uma que também aceita 'ignored'
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.transactions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%pending_review%'
  loop
    execute format('alter table public.transactions drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.transactions
  add constraint transactions_status_check
  check (status in ('confirmed', 'pending_review', 'ignored'));

-- Conferência: nada pode ter mudado nos lançamentos
do $$
declare a record; d record;
begin
  select * into a from _antes;
  select count(*) as n, coalesce(sum(amount), 0) as s into d from public.transactions;
  if a.n <> d.n or a.s <> d.s then
    raise exception 'Conferência falhou: antes % / %, depois % / %', a.n, a.s, d.n, d.s;
  end if;
end $$;

commit;

select 'ok' as resultado,
       (select count(*) from public.transactions) as lancamentos,
       (select sum(amount) from public.transactions) as soma;
