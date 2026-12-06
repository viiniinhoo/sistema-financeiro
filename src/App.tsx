import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { Login } from './pages/Login'
import { Welcome } from './pages/Welcome'
import Dashboard from './pages/Dashboard'
import { Transactions } from './pages/Transactions'
import { Calculator } from './pages/Calculator'
import { Categories } from './pages/Categories'
import Analytics from './pages/Analytics'
import { Recurring } from './pages/Recurring'
import { Settings } from './pages/Settings'
import { Accounts } from './pages/Accounts'
import { Review } from './pages/Review'
import { Layout } from './components/Layout'
import { UIProvider } from './contexts/UIContext'
import { ToastProvider } from './contexts/ToastContext'
import { ProfileProvider } from './contexts/ProfileContext'
import { FinanceDataProvider } from './contexts/FinanceDataContext'

function Splash() {
  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-app">
      <div className="w-8 h-8 border-[3px] border-primary border-t-transparent rounded-full animate-spin" />
    </div>
  )
}

// Exige login; quem ainda não tem lar vai para as boas-vindas
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { session, loading, householdId } = useAuth()
  if (loading) return <Splash />
  if (!session) return <Navigate to="/login" replace />
  if (!householdId) return <Navigate to="/bem-vindo" replace />
  return <>{children}</>
}

function WelcomeRoute() {
  const { session, loading } = useAuth()
  if (loading) return <Splash />
  if (!session) return <Navigate to="/login" replace />
  return <Welcome />
}

const page = (el: React.ReactNode) => (
  <ProtectedRoute>
    <Layout>{el}</Layout>
  </ProtectedRoute>
)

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
                  <Route path="/bem-vindo" element={<WelcomeRoute />} />
                  <Route path="/" element={page(<Dashboard />)} />
                  <Route path="/transacoes" element={page(<Transactions />)} />
                  <Route path="/categorias" element={page(<Categories />)} />
                  <Route path="/recorrentes" element={page(<Recurring />)} />
                  <Route path="/analise" element={page(<Analytics />)} />
                  <Route path="/calculadora" element={page(<Calculator />)} />
                  <Route path="/contas" element={page(<Accounts />)} />
                  <Route path="/revisar" element={page(<Review />)} />
                  <Route path="/perfil" element={page(<Settings />)} />
                  {/* Endereços antigos (PWA instalado / favoritos) */}
                  <Route path="/contas-fixas" element={<Navigate to="/recorrentes" replace />} />
                  <Route path="/assinaturas" element={<Navigate to="/recorrentes" replace />} />
                  <Route path="/metas" element={<Navigate to="/" replace />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </BrowserRouter>
            </FinanceDataProvider>
          </UIProvider>
        </ProfileProvider>
      </ToastProvider>
    </AuthProvider>
  )
}

export default App
