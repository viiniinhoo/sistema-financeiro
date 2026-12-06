-- =====================================================================
-- FASE 5 / SCRIPT 06: SINCRONIZAÇÃO AUTOMÁTICA DO OPEN FINANCE
--
-- Agenda a função "pluggy-sync" para rodar sozinha às 7h e às 19h (Brasília).
-- Não toca em nenhum lançamento: só liga as extensões de agendamento,
-- guarda uma senha aleatória no cofre do Supabase (Vault) e cria o agendamento.
--
-- ANTES DE RODAR: troque COLE_AQUI_A_ANON_KEY (lá embaixo) pela chave "anon"
-- do projeto (Project Settings → API Keys → aba "Legacy API keys" → anon public).
-- É a mesma chave pública que o app já usa; ela não dá acesso aos dados.
--
-- DEPOIS DE RODAR: copie a senha mostrada no resultado e cadastre em
-- Edge Functions → Secrets com o nome SYNC_CRON_SECRET.
-- Rodar de novo é seguro: mantém a mesma senha e recria o agendamento.
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Senha do agendamento: criada uma vez só, guardada cifrada no Vault
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'pluggy_cron_secret') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'pluggy_cron_secret',
      'Senha do agendamento do Open Finance (igual ao segredo SYNC_CRON_SECRET da função)'
    );
  end if;
end $$;

-- Recria o agendamento (07:00 e 19:00 de Brasília = 10:00 e 22:00 UTC)
select cron.unschedule(jobid) from cron.job where jobname = 'pluggy-sync-diario';

select cron.schedule(
  'pluggy-sync-diario',
  '0 10,22 * * *',
  $job$
  select net.http_post(
    url := 'https://ylyzekshalhnfmilzofo.supabase.co/functions/v1/pluggy-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer COLE_AQUI_A_ANON_KEY',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'pluggy_cron_secret')
    ),
    body := '{"action":"cron"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $job$
);

-- Resultado: o agendamento criado e a senha para cadastrar como SYNC_CRON_SECRET
select j.jobname, j.schedule,
       (select decrypted_secret from vault.decrypted_secrets where name = 'pluggy_cron_secret') as copiar_para_SYNC_CRON_SECRET
from cron.job j
where j.jobname = 'pluggy-sync-diario';
