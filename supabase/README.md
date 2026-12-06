# Banco de dados (Supabase)

Scripts SQL do sistema, para rodar no **SQL Editor** do painel do Supabase, **na ordem**.
Todos rodam dentro de uma transação e conferem os lançamentos no final:
se algo não bater, nada é gravado.

| Ordem | Arquivo | O que faz | Altera dados? |
|---|---|---|---|
| 0 | `00_diagnostico.sql` | Mostra a estrutura e os totais do banco | Não (só leitura) |
| 0b | `00b_backup.sql` | Copia as 6 tabelas para o schema `backup_20261206` | Não (só cria cópia) |
| 1 | `migrations/01_lares_membros_perfis.sql` | Lares, membros, convites, perfis; liga Vinicius e Katy ao lar atual | Só acrescenta |
| 2 | `migrations/02_contas_recorrentes_open_finance.sql` | Contas/cartões, recorrentes, regras de categoria, base do Open Finance; colunas novas em lançamentos | Só acrescenta e preenche colunas novas |
| 3 | `migrations/03_regras_de_acesso.sql` | Troca as regras abertas por "só membros do lar" | Só regras de acesso |
| 3b | `migrations/03b_reverter_regras.sql` | Emergência: desfaz o 3 | Só regras de acesso |
| 4 | `migrations/04_sincronizar_recorrentes.sql` | Mantém recorrentes em dia com as tabelas antigas | Só acrescenta |
| 5 | `migrations/05_open_finance_importacao.sql` | Data de corte e último erro nas conexões; status `ignored` nos lançamentos | Só acrescenta |
| 6 | `migrations/06_visao_padrao.sql` | Visão com que as telas abrem (Nosso / Meu / outra pessoa), por perfil | Só acrescenta |
| 7 | `migrations/07_assinaturas_sem_lancamento_automatico.sql` | Desliga o "lançar sozinho" dos recorrentes (a cobrança vem pelo banco) | Só muda `recurring_items.auto_post` |

## Open Finance (função `pluggy-sync`)

Código em `functions/pluggy-sync/index.ts`. Publicar em **Edge Functions → Deploy a new function → Via editor**,
com o nome `pluggy-sync`, colando o código (deixe "Verify JWT" ligado). Ou pela linha de comando:
`supabase functions deploy pluggy-sync`.

As chaves do Meu Pluggy ficam **só** nos segredos da função (Edge Functions → Secrets), uma trinca por pessoa:
`PLUGGY_<NOME>_CLIENT_ID`, `PLUGGY_<NOME>_CLIENT_SECRET` e `PLUGGY_<NOME>_EMAIL` (o e-mail de login no app).
Nunca no banco, no código ou no Git.

O que vem do banco entra como `pending_review` e só conta nas telas depois de confirmado em **Revisar importados**.
"Ignorar" muda para `ignored`: o lançamento fica guardado, fora das contas, e não volta a ser importado.

## Referência do diagnóstico (06/12/2026)

Usada para conferir que nada se perdeu.

| Item | Valor |
|---|---|
| Lançamentos | 732 |
| Soma de `amount` | 130.548,86 |
| Receitas | 36 (49.054,18) |
| Gastos | 691 (75.099,91) |
| Investimentos | 5 (6.394,77) |
| Período | 01/04/2026 a 04/04/2027 (parcelas futuras) |
| Categorias / contas fixas / assinaturas / metas | 17 / 4 / 6 / 1 |
| Lar de todos os dados | `11111111-1111-1111-1111-111111111111` |

Os números de lançamentos podem crescer entre o diagnóstico e os scripts, se alguém cadastrar algo. Por isso cada script compara o "antes" e o "depois" dele mesmo.

Sincronização: por enquanto é manual (botão de atualizar em Contas e cartões → Open Finance).
A função já aceita uma chamada agendada com o cabeçalho `x-cron-secret` (segredo `SYNC_CRON_SECRET`),
mas o agendamento ainda não foi criado.
