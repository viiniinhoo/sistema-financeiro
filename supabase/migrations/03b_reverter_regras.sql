-- =====================================================================
-- EMERGÊNCIA: desfaz o script 03 se o app parar de mostrar os dados.
-- Libera de novo o acesso para usuários LOGADOS (não para anônimos).
-- Não mexe em nenhum dado. Depois de rodar, avise o Claude para investigar.
-- =====================================================================

begin;

drop policy if exists "emergencia_logados" on public.transactions;
create policy "emergencia_logados" on public.transactions for all to authenticated using (true) with check (true);

drop policy if exists "emergencia_logados" on public.categories;
create policy "emergencia_logados" on public.categories for all to authenticated using (true) with check (true);

drop policy if exists "emergencia_logados" on public.fixed_bills;
create policy "emergencia_logados" on public.fixed_bills for all to authenticated using (true) with check (true);

drop policy if exists "emergencia_logados" on public.subscriptions;
create policy "emergencia_logados" on public.subscriptions for all to authenticated using (true) with check (true);

drop policy if exists "emergencia_logados" on public.goals;
create policy "emergencia_logados" on public.goals for all to authenticated using (true) with check (true);

commit;
