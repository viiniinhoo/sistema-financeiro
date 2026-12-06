import { useState } from 'react'
import { Trash2, Wand2 } from 'lucide-react'
import { useFinanceData } from '../hooks/useFinanceData'
import { useToast } from '../contexts/ToastContext'
import { Button, Field, Sheet } from './ui'
import { cx, inputClass } from './ui/styles'

// Regras "descrição contém X → categoria Y": sugerem a categoria no novo lançamento
// (e, na Fase 5, classificam o que vier do Open Finance)
export function RulesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { categoryRules, categories, upsertRule, deleteRule } = useFinanceData()
  const { showToast } = useToast()
  const [pattern, setPattern] = useState('')
  const [categoryId, setCategoryId] = useState('')

  const usable = categories.filter(c => !c.is_archived && c.type !== 'investment')

  const add = async () => {
    if (pattern.trim().length < 2 || !categoryId) {
      showToast('Digite um trecho da descrição e escolha a categoria.', 'error')
      return
    }
    if (await upsertRule({ pattern, category_id: categoryId })) {
      showToast('Regra criada', 'success')
      setPattern('')
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Regras automáticas">
      <p className="text-sm text-muted mb-4">
        Quando a descrição de um novo lançamento contiver o texto, a categoria já vem escolhida. Ex.: “ifood” → Alimentação.
      </p>

      <div className="rounded-2xl bg-surface-2 p-3 space-y-2.5 mb-4">
        <Field label="Se a descrição contém">
          <input className={cx(inputClass, 'bg-surface')} value={pattern} placeholder="ifood" onChange={e => setPattern(e.target.value)} />
        </Field>
        <Field label="Usar a categoria">
          <select className={cx(inputClass, 'bg-surface appearance-none')} value={categoryId} onChange={e => setCategoryId(e.target.value)}>
            <option value="">Escolha…</option>
            {usable.map(c => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name} {c.type === 'income' ? '(receita)' : ''}
              </option>
            ))}
          </select>
        </Field>
        <Button onClick={add}>
          <Wand2 size={17} /> Criar regra
        </Button>
      </div>

      {categoryRules.length === 0 ? (
        <p className="text-sm text-muted text-center py-4">Nenhuma regra ainda.</p>
      ) : (
        <div className="divide-y divide-line">
          {categoryRules.map(r => {
            const cat = categories.find(c => c.id === r.category_id)
            return (
              <div key={r.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-base text-ink truncate">“{r.pattern}”</p>
                  <p className="text-xs text-muted truncate">
                    → {cat?.icon} {cat?.name ?? 'categoria removida'}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Excluir regra ${r.pattern}`}
                  onClick={async () => (await deleteRule(r.id)) && showToast('Regra excluída', 'success')}
                  className="w-9 h-9 rounded-full bg-expense-soft text-expense flex items-center justify-center shrink-0"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            )
          })}
        </div>
      )}
    </Sheet>
  )
}
