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
