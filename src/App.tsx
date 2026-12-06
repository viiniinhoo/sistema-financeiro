import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { Login } from './pages/Login'
import Dashboard from './pages/Dashboard'
import { Transactions } from './pages/Transactions'
import { Calculator } from './pages/Calculator'
import { Categories } from './pages/Categories'
import Analytics from './pages/Analytics'
import { FixedBills } from './pages/FixedBills'
import { Subscriptions } from './pages/Subscriptions'
import { Layout } from './components/Layout'
import { UIProvider } from './contexts/UIContext'
import { ToastProvider } from './contexts/ToastContext'
import { ProfileProvider } from './contexts/ProfileContext'
import { FinanceDataProvider } from './contexts/FinanceDataContext'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth()
  
  if (loading) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-white dark:bg-slate-950">
        <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
      </div>
    )
  }
  
  if (!session) {
    return <Navigate to="/login" replace />
  }
  
  return <>{children}</>
}


function App() {
  return (
    <AuthProvider>
      <ToastProvider>
      <ProfileProvider>
      <UIProvider>
      <FinanceDataProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<ProtectedRoute><Layout><Dashboard /></Layout></ProtectedRoute>} />
            <Route path="/transacoes" element={<ProtectedRoute><Layout><Transactions /></Layout></ProtectedRoute>} />
            <Route path="/analise" element={<ProtectedRoute><Layout><Analytics /></Layout></ProtectedRoute>} />
            <Route path="/categorias" element={<ProtectedRoute><Layout><Categories /></Layout></ProtectedRoute>} />
            <Route path="/calculadora" element={<ProtectedRoute><Layout><Calculator /></Layout></ProtectedRoute>} />
            <Route path="/contas-fixas" element={<ProtectedRoute><Layout><FixedBills /></Layout></ProtectedRoute>} />
            <Route path="/assinaturas" element={<ProtectedRoute><Layout><Subscriptions /></Layout></ProtectedRoute>} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </BrowserRouter>
      </FinanceDataProvider>
      </UIProvider>
      </ProfileProvider>
      </ToastProvider>
    </AuthProvider>
  )
}

export default App;
