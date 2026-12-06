// Utilitários de classe compartilhados pelos componentes da interface
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// Campo de texto padrão; fonte 16px evita o zoom automático do iPhone
export const inputClass =
  'w-full h-12 px-4 rounded-2xl bg-surface-2 text-ink text-[16px] outline-none border border-transparent focus:border-primary placeholder:text-muted'
