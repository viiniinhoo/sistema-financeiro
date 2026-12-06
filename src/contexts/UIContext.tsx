import { createContext, useContext, useEffect, useRef, useState } from 'react'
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
})

export const UIProvider = ({ children }: { children: React.ReactNode }) => {
  const [isBottomNavVisible, setBottomNavVisible] = useState(true)
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [addType, setAddType] = useState<'income' | 'expense' | 'investment'>('expense')
  const { profile } = useProfile()
  const [showValues, setShowValues] = useState(false)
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
      setAddType
    }}>
      {children}
    </UIContext.Provider>
  )
}

export const useUI = () => useContext(UIContext)
