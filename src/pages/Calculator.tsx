import { useMemo, useState } from 'react'
import { Info } from 'lucide-react'
import { formatBRL, parseAmount } from '../lib/finance'
import { Card, Page, TopBar } from '../components/ui'
import { cx } from '../components/ui/styles'

// Simulador de juros compostos (não usa dados do banco)
export function Calculator() {
  const [initial, setInitial] = useState('')
  const [monthly, setMonthly] = useState('')
  const [rate, setRate] = useState('')
  const [months, setMonths] = useState('')

  const result = useMemo(() => {
    const p = parseAmount(initial)
    const m = parseAmount(monthly)
    const r = parseAmount(rate) / 100
    const n = Math.max(0, Math.round(parseAmount(months)))
    const final = r === 0 ? p + m * n : p * Math.pow(1 + r, n) + m * ((Math.pow(1 + r, n) - 1) / r)
    const invested = p + m * n
    return { final, invested, interest: final - invested }
  }, [initial, monthly, rate, months])

  return (
    <>
      <TopBar title="Simulador" />
      <Page>
        <div className="md:grid md:grid-cols-2 md:gap-6 md:items-start">
          <div className="rounded-3xl bg-hero border border-hero-line p-5 mb-4 text-white">
            <p className="text-sm text-hero-muted">Valor futuro estimado</p>
            <p className="text-3xl font-semibold num mt-1 tracking-tight">{formatBRL(result.final)}</p>
            <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-white/10">
              <div>
                <p className="text-xs text-hero-muted">Total aportado</p>
                <p className="text-sm font-semibold num">{formatBRL(result.invested)}</p>
              </div>
              <div>
                <p className="text-xs text-hero-muted">Juros ganhos</p>
                <p className="text-sm font-semibold num text-hero-income">{formatBRL(result.interest)}</p>
              </div>
            </div>
          </div>

          <div>
            <div className="grid grid-cols-2 gap-2.5 mb-4">
              <CalcInput label="Valor inicial" prefix="R$" value={initial} onChange={setInitial} />
              <CalcInput label="Aporte mensal" prefix="R$" value={monthly} onChange={setMonthly} />
              <CalcInput label="Juros ao mês" suffix="%" value={rate} onChange={setRate} />
              <CalcInput label="Prazo" suffix="meses" value={months} onChange={setMonths} />
            </div>
            <Card className="p-3.5 flex gap-2.5">
              <Info size={16} className="text-muted shrink-0 mt-0.5" />
              <p className="text-sm text-muted">Apenas uma simulação. Não garante rentabilidade futura.</p>
            </Card>
          </div>
        </div>
      </Page>
    </>
  )
}

function CalcInput({
  label,
  value,
  onChange,
  prefix,
  suffix,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  prefix?: string
  suffix?: string
}) {
  return (
    <label className="block bg-surface border border-line rounded-2xl p-3 focus-within:border-primary transition">
      <span className="block text-xs text-muted mb-1">{label}</span>
      <span className="flex items-center gap-1.5">
        {prefix && <span className="text-sm text-muted">{prefix}</span>}
        <input
          inputMode="decimal"
          placeholder="0"
          value={value}
          onChange={e => onChange(e.target.value)}
          className={cx('w-full min-w-0 bg-transparent outline-none text-[16px] font-semibold text-ink num placeholder:text-line')}
        />
        {suffix && <span className="text-sm text-muted whitespace-nowrap">{suffix}</span>}
      </span>
    </label>
  )
}
