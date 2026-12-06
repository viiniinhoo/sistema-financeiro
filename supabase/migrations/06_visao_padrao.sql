-- =====================================================================
-- SCRIPT 06: VISÃO PADRÃO POR PESSOA
--
-- Só ACRESCENTA a coluna profiles.default_view: com qual visão as telas abrem
--   'all' = Nosso, 'me' = Meu, ou o id (uuid) da outra pessoa do lar.
-- Vazia = cada tela usa o padrão dela (Início e Contas em Nosso, Revisar em Meu).
-- Não mexe em nenhum lançamento. Roda dentro de uma transação, com conferência no final.
-- =====================================================================

begin;

create temp table _antes on commit drop as
  select count(*) as n, coalesce(sum(amount), 0) as s from public.transactions;

alter table public.profiles
  add column if not exists default_view text;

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
       (select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'profiles' and column_name = 'default_view') as coluna_criada;
