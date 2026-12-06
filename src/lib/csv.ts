import type { Transaction } from '../types/finance'

const TYPE_LABEL = { income: 'Receita', expense: 'Gasto', investment: 'Investimento' } as const

// Planilha para o Excel em português: separador ";" , vírgula decimal e BOM para acentos
export function downloadTransactionsCsv(
  rows: Transaction[],
  opts: { fileName: string; categoryName: (t: Transaction) => string; accountName: (t: Transaction) => string; personName: (t: Transaction) => string }
) {
  const esc = (v: string) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const header = ['Data', 'Descrição', 'Tipo', 'Categoria', 'Valor', 'Pagamento', 'Conta', 'Pessoa', 'Parcela']
  const lines = rows
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(t =>
      [
        t.date.slice(0, 10).split('-').reverse().join('/'),
        t.description,
        TYPE_LABEL[t.type] ?? t.type,
        opts.categoryName(t),
        (t.type === 'income' ? 1 : -1) * (Number(t.amount) || 0),
        t.payment_method ?? '',
        opts.accountName(t),
        opts.personName(t),
        t.installment_total && t.installment_total > 1 ? `${t.installment_current}/${t.installment_total}` : '',
      ]
        .map(v => (typeof v === 'number' ? v.toFixed(2).replace('.', ',') : esc(String(v))))
        .join(';')
    )
  const blob = new Blob(['﻿' + [header.join(';'), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = opts.fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
