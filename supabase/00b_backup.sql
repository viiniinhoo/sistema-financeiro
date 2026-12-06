-- =====================================================================
-- BACKUP ANTES DA FASE 1
-- Cria uma cópia completa das 6 tabelas atuais dentro do próprio banco,
-- num schema separado (backup_20261206). Não altera as tabelas originais.
-- O schema de backup não é exposto pela API do app.
--
-- Rodar UMA vez, antes do 01. Pode rodar de novo sem problema:
-- se a cópia já existir, ela é mantida como está.
-- =====================================================================

create schema if not exists backup_20261206;

create table if not exists backup_20261206.transactions  as table public.transactions;
create table if not exists backup_20261206.categories    as table public.categories;
create table if not exists backup_20261206.fixed_bills   as table public.fixed_bills;
create table if not exists backup_20261206.subscriptions as table public.subscriptions;
create table if not exists backup_20261206.goals         as table public.goals;
create table if not exists backup_20261206.households    as table public.households;

-- Conferência: original x cópia (as duas colunas de cada linha devem ser iguais)
select 'transactions' as tabela,
       (select count(*) from public.transactions)           as original,
       (select count(*) from backup_20261206.transactions)  as copia,
       (select sum(amount) from public.transactions)          as soma_original,
       (select sum(amount) from backup_20261206.transactions) as soma_copia
union all select 'categories',    (select count(*) from public.categories),    (select count(*) from backup_20261206.categories),    null, null
union all select 'fixed_bills',   (select count(*) from public.fixed_bills),   (select count(*) from backup_20261206.fixed_bills),   null, null
union all select 'subscriptions', (select count(*) from public.subscriptions), (select count(*) from backup_20261206.subscriptions), null, null
union all select 'goals',         (select count(*) from public.goals),         (select count(*) from backup_20261206.goals),         null, null
union all select 'households',    (select count(*) from public.households),    (select count(*) from backup_20261206.households),    null, null;
