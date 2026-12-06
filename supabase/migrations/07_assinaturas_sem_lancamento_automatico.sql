-- =====================================================================
-- SCRIPT 07: ASSINATURAS DEIXAM DE SER LANÇADAS SOZINHAS
--
-- Com os bancos conectados, a cobrança real da assinatura já chega pelo
-- Open Finance. O lançamento automático do app passaria a contar em dobro.
-- Este script só DESLIGA a opção "Lançar sozinho todo mês" (auto_post) nos
-- recorrentes. Não apaga nada: os lançamentos já feitos continuam no extrato.
-- Para religar em algum item (ex.: pago em cartão não conectado), use a
-- opção na tela Recorrentes.
-- Roda dentro de uma transação, com conferência no final.
-- =====================================================================

begin;

create temp table _antes on commit drop as
  select count(*) as n, coalesce(sum(amount), 0) as s from public.transactions;

update public.recurring_items
   set auto_post = false
 where auto_post = true;

-- Conferência: nenhum lançamento pode ter mudado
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
       (select count(*) from public.recurring_items where auto_post) as ainda_automaticos;
