-- =====================================================================
-- FASE 0 - DIAGNÓSTICO (SOMENTE LEITURA)
-- Não altera nada no banco. Só lê a estrutura e faz contagens.
--
-- Como usar:
--   1. Supabase > SQL Editor > New query
--   2. Cole este arquivo inteiro e clique em "Run"
--   3. O resultado é UMA célula ("diagnostico"): copie o conteúdo todo
--      e cole na conversa com o Claude.
--
-- Privacidade: e-mails aparecem mascarados (3 primeiras letras) e não
-- há valores de lançamentos individuais, só contagens e somas.
-- Colunas que talvez não existam são lidas via to_jsonb(linha)->>'col',
-- então o script não quebra se a estrutura for diferente da esperada.
-- =====================================================================

select jsonb_pretty(jsonb_build_object(

  -- 1. Tabelas e colunas reais do schema public
  'colunas', (
    select jsonb_object_agg(table_name, cols)
    from (
      select table_name,
             jsonb_agg(column_name || ' ' || data_type
                       || case when is_nullable = 'NO' then ' NOT NULL' else '' end
                       || coalesce(' DEFAULT ' || column_default, '')
                       order by ordinal_position) as cols
      from information_schema.columns
      where table_schema = 'public'
      group by table_name
    ) c
  ),

  -- 2. RLS ligado/desligado por tabela
  'rls_ativo', (
    select jsonb_object_agg(c.relname, c.relrowsecurity)
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
  ),

  -- 3. Regras de acesso (policies) atuais
  'policies', (
    select jsonb_agg(jsonb_build_object(
      'tabela', tablename, 'nome', policyname, 'comando', cmd,
      'roles', roles, 'using', qual, 'with_check', with_check))
    from pg_policies where schemaname = 'public'
  ),

  -- 4. Índices, chaves e restrições
  'indices', (
    select jsonb_agg(tablename || ': ' || indexdef)
    from pg_indexes where schemaname = 'public'
  ),
  'constraints', (
    select jsonb_agg(conrelid::regclass::text || ': ' || pg_get_constraintdef(oid))
    from pg_constraint
    where connamespace = 'public'::regnamespace
  ),

  -- 5. Funções e gatilhos existentes
  'funcoes', (
    select jsonb_agg(p.proname)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  ),
  'gatilhos', (
    select jsonb_agg(event_object_table || ': ' || trigger_name)
    from information_schema.triggers where trigger_schema = 'public'
  ),

  -- 6. Usuários (e-mail mascarado) e vínculos com o lar
  'usuarios', (
    select jsonb_agg(jsonb_build_object(
      'id', id,
      'email', left(email, 3) || '***',
      'full_name', raw_user_meta_data->>'full_name',
      'criado_em', created_at::date,
      'ultimo_login', last_sign_in_at::date))
    from auth.users
  ),
  -- (household_members não existe neste banco: confirmado em 06/12/2026)
  'tabelas_existentes', (
    select jsonb_agg(table_name order by table_name)
    from information_schema.tables
    where table_schema = 'public'
  ),

  -- 7. Lançamentos: totais por lar, por tipo, por quem cadastrou
  'transactions_total', (
    select jsonb_build_object(
      'linhas', count(*),
      'soma_amount', sum(amount),
      'data_min', min(date), 'data_max', max(date))
    from public.transactions
  ),
  'transactions_por_lar', (
    select jsonb_object_agg(coalesce(hid, '(vazio)'), jsonb_build_object('linhas', n, 'soma', s))
    from (select household_id::text hid, count(*) n, sum(amount) s
          from public.transactions group by 1) x
  ),
  'transactions_por_tipo', (
    select jsonb_object_agg(coalesce(type, '(vazio)'), jsonb_build_object('linhas', n, 'soma', s))
    from (select type, count(*) n, sum(amount) s
          from public.transactions group by 1) x
  ),
  'transactions_por_created_by', (
    select jsonb_object_agg(coalesce(cb, '(vazio)'), n)
    from (select created_by cb, count(*) n
          from public.transactions group by 1) x
  ),
  'transactions_por_meio_pagamento', (
    select jsonb_object_agg(coalesce(pm, '(vazio)'), n)
    from (select to_jsonb(t)->>'payment_method' pm, count(*) n
          from public.transactions t group by 1) x
  ),
  'transactions_detalhes', (
    select jsonb_build_object(
      'sem_category_id', count(*) filter (where to_jsonb(t)->>'category_id' is null),
      'com_parcelamento', count(*) filter (where to_jsonb(t)->>'installment_group_id' is not null),
      'grupos_de_parcelas', count(distinct to_jsonb(t)->>'installment_group_id'),
      'sem_created_at', count(*) filter (where to_jsonb(t)->>'created_at' is null))
    from public.transactions t
  ),

  -- 8. Outras tabelas: contagem por lar (coluna lida de forma segura)
  'categories_por_lar', (
    select jsonb_object_agg(coalesce(hid, '(vazio)'), n)
    from (select to_jsonb(c)->>'household_id' hid, count(*) n
          from public.categories c group by 1) x
  ),
  'categories_por_tipo', (
    select jsonb_object_agg(coalesce(tp, '(vazio)'), n)
    from (select to_jsonb(c)->>'type' tp, count(*) n
          from public.categories c group by 1) x
  ),
  'fixed_bills_por_lar', (
    select jsonb_object_agg(coalesce(hid, '(vazio)'), n)
    from (select to_jsonb(f)->>'household_id' hid, count(*) n
          from public.fixed_bills f group by 1) x
  ),
  'subscriptions_por_lar', (
    select jsonb_object_agg(coalesce(hid, '(vazio)'), n)
    from (select coalesce(to_jsonb(s)->>'household_id', 'user:' || (to_jsonb(s)->>'user_id')) hid,
                 count(*) n
          from public.subscriptions s group by 1) x
  ),
  'goals_por_lar', (
    select jsonb_object_agg(coalesce(hid, '(vazio)'), n)
    from (select to_jsonb(g)->>'household_id' hid, count(*) n
          from public.goals g group by 1) x
  )

)) as diagnostico;
