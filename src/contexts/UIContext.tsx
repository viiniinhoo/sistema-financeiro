import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useProfile } from './ProfileContext'

type UIContextType = {
  showValues: boolean
  toggleShowValues: () => void
  isBottomNavVisible: boolean
  setBottomNavVisible: (visible: boolean) => void
  isAddOpen: boolean
  setIsAddOpen: (open: boolean) => void
  addType: 'income' | 'expense' | 'investment'
  setAddType: (type: 'income' | 'expense' | 'investment') => void
  // Mês em foco, compartilhado entre Início, Extrato, Orçamento e Recorrentes
  month: Date
  setMonth: (d: Date) => void
}

const UIContext = createContext<UIContextType>({
  showValues: false,
  toggleShowValues: () => {},
  isBottomNavVisible: true,
  setBottomNavVisible: () => {},
  isAddOpen: false,
  setIsAddOpen: () => {},
  addType: 'expense',
  setAddType: () => {},
  month: new Date(),
  setMonth: () => {},
})

export const UIProvider = ({ children }: { children: React.ReactNode }) => {
  // Contador: cada painel aberto esconde a barra inferior; ela volta quando todos fecham
  const [hiddenCount, setHiddenCount] = useState(0)
  const isBottomNavVisible = hiddenCount === 0
  const setBottomNavVisible = useCallback(
    (visible: boolean) => setHiddenCount(c => Math.max(0, c + (visible ? -1 : 1))),
    []
  )
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [addType, setAddType] = useState<'income' | 'expense' | 'investment'>('expense')
  const { profile } = useProfile()
  const [showValues, setShowValues] = useState(false)
  const [month, setMonth] = useState(() => new Date())
  const appliedForUser = useRef<string | null>(null)

  // Ao abrir o app, os valores começam ocultos ou visíveis conforme a preferência da pessoa
  useEffect(() => {
    if (profile && appliedForUser.current !== profile.user_id) {
      appliedForUser.current = profile.user_id
      setShowValues(!profile.hide_values_default)
    }
  }, [profile])

  const toggleShowValues = () => setShowValues(prev => !prev)

  return (
    <UIContext.Provider value={{ 
      showValues, 
      toggleShowValues, 
      isBottomNavVisible, 
      setBottomNavVisible,
      isAddOpen,
      setIsAddOpen,
      addType,
      setAddType,
      month,
      setMonth,
    }}>
      {children}
    </UIContext.Provider>
  )
}

export const useUI = () => useContext(UIContext)
