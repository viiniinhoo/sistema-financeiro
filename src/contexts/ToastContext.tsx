import { createContext, useCallback, useContext, useRef, useState } from 'react'

type ToastKind = 'error' | 'success' | 'info'
type Toast = { id: number; message: string; kind: ToastKind }

const ToastContext = createContext<{ showToast: (message: string, kind?: ToastKind) => void }>({
  showToast: () => {},
})

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(1)

  const showToast = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = nextId.current++
    setToasts(prev => [...prev, { id, message, kind }])
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000)
  }, [])

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        className="fixed left-0 right-0 z-[300] flex flex-col items-center gap-2 px-6 pointer-events-none"
        style={{ top: 'calc(env(safe-area-inset-top, 0px) + 1rem)' }}
      >
        {toasts.map(t => (
          <div
            key={t.id}
            role="status"
            className={`max-w-sm w-full px-4 py-3 rounded-2xl shadow-xl text-xs font-bold animate-in slide-in-from-top-2 ${
              t.kind === 'error'
                ? 'bg-rose-600 text-white'
                : t.kind === 'success'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-900 text-white'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)
