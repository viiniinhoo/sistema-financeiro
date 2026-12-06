import { ArrowUpRight, ArrowDownLeft, ChevronRight, ChevronLeft, Search, Calendar, Plus, SlidersHorizontal } from 'lucide-react'
import { useFinanceData } from '../hooks/useFinanceData'
import { format, startOfMonth, endOfMonth, isWithinInterval, addMonths, subMonths } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { useState, useMemo } from 'react'
import { AddTransaction } from '../components/AddTransaction'

export function Transactions() {
  const { transactions, categories } = useFinanceData()
  const [searchTerm, setSearchTerm] = useState('')
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense'>('all')
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<'all' | 'Pix' | 'Débito' | 'Crédito'>('all')
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [editingTransaction, setEditingTransaction] = useState<any>(null)
  const [selectedDate, setSelectedDate] = useState(new Date())
  const [dateScope, setDateScope] = useState<'upToToday' | 'fullMonth'>('upToToday')
  const [creatorFilter, setCreatorFilter] = useState<string>('all')
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false)

  const creators = useMemo(() => {
    const list = transactions
      .map(t => t.created_by)
      .filter((name): name is string => Boolean(name))
      .map(name => {
        if (name.includes('@')) {
          return name.split('@')[0]
        }
        return name.split(' ')[0]
      })
    return Array.from(new Set(list))
  }, [transactions])

  const filteredTransactions = useMemo(() => {
    const start = startOfMonth(selectedDate)
    const end = endOfMonth(selectedDate)
    const todayStr = format(new Date(), 'yyyy-MM-dd')

    return transactions.filter(t => {
      const matchesSearch = t.description.toLowerCase().includes(searchTerm.toLowerCase())
      const matchesFilter = filterType === 'all' || t.type === filterType
      const matchesPayment = paymentMethodFilter === 'all' || t.payment_method === paymentMethodFilter
      const isInMonth = isWithinInterval(new Date(t.date + 'T12:00:00'), { start, end })
      
      // Filtro até o dia atual
      const isBeforeOrToday = dateScope === 'fullMonth' || t.date <= todayStr

      const createdByClean = t.created_by 
        ? (t.created_by.includes('@') ? t.created_by.split('@')[0] : t.created_by.split(' ')[0])
        : ''
      const matchesCreator = creatorFilter === 'all' || createdByClean === creatorFilter

      return matchesSearch && matchesFilter && matchesPayment && isInMonth && isBeforeOrToday && matchesCreator
    })
  }, [transactions, searchTerm, filterType, paymentMethodFilter, selectedDate, dateScope, creatorFilter])
  
  const totalValue = useMemo(() => {
    return filteredTransactions.reduce((acc, t) => {
      return acc + (t.type === 'income' ? t.amount : -t.amount)
    }, 0)
  }, [filteredTransactions])

  const handlePrevMonth = () => setSelectedDate(prev => subMonths(prev, 1))
  const handleNextMonth = () => setSelectedDate(prev => addMonths(prev, 1))

  // Group transactions by date
  const groupedTransactions = filteredTransactions.reduce((groups: any, transaction) => {
    const dateKey = transaction.date ? transaction.date.split('T')[0] : new Date().toISOString().split('T')[0]
    if (!groups[dateKey]) {
      groups[dateKey] = []
    }
    groups[dateKey].push(transaction)
    return groups
  }, {})

  const sortedDates = Object.keys(groupedTransactions).sort((a, b) => b.localeCompare(a))

  return (
    <div className="px-6 py-8 pb-32 md:pb-12 max-w-4xl mx-auto w-full">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white leading-none">Extrato</h1>
          <p className="text-slate-400 text-[9px] font-bold uppercase tracking-widest mt-1 flex items-center gap-2 whitespace-nowrap">
            Movimentações <span className="opacity-40">•</span> <span className="text-slate-600 dark:text-slate-300">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(totalValue)}</span>
          </p>
        </div>
        
        <div className="flex items-center gap-3 self-start sm:self-auto">
           {/* Scope Toggle (Até Hoje vs Mês Completo) */}
           <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-full border border-slate-200/60 dark:border-slate-700">
             <button
               onClick={() => setDateScope('upToToday')}
               className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-tight transition-all ${
                 dateScope === 'upToToday'
                   ? 'bg-indigo-600 text-white shadow-sm'
                   : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
               }`}
             >
               Até Hoje
             </button>
             <button
               onClick={() => setDateScope('fullMonth')}
               className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-tight transition-all ${
                 dateScope === 'fullMonth'
                   ? 'bg-indigo-600 text-white shadow-sm'
                   : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
               }`}
             >
               Mês Completo
             </button>
           </div>

           <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-1 rounded-full shadow-sm">
              <button onClick={handlePrevMonth} className="p-1.5 text-slate-400 hover:text-indigo-600 transition-colors">
                <ChevronLeft size={16} />
              </button>
              <span className="text-[10px] font-black text-slate-800 dark:text-slate-200 px-2 min-w-[80px] text-center capitalize">
                {format(selectedDate, 'MMM yyyy', { locale: ptBR })}
              </span>
              <button onClick={handleNextMonth} className="p-1.5 text-slate-400 hover:text-indigo-600 transition-colors">
                <ChevronRight size={16} />
              </button>
           </div>
        </div>
      </header>

      {/* Filter Bar */}
      <div className="flex gap-3 mb-8">
         <div className="flex-1 bg-white border border-slate-100 rounded-2xl px-4 py-3 flex items-center gap-3 focus-within:border-indigo-300 transition-colors">
            <Search size={18} className="text-slate-300" />
            <input 
              type="text" 
              placeholder="Buscar lançamento..." 
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="bg-transparent outline-none w-full text-xs font-bold uppercase tracking-tight" 
            />
         </div>
         <button 
           type="button"
           onClick={() => setShowAdvancedFilters(prev => !prev)}
           className={`px-3.5 rounded-2xl flex items-center justify-center border transition-all ${
             showAdvancedFilters || paymentMethodFilter !== 'all' || creatorFilter !== 'all'
               ? 'bg-indigo-50 border-indigo-200 text-indigo-600' 
               : 'bg-white border-slate-100 text-slate-400 hover:text-slate-600'
           }`}
         >
           <SlidersHorizontal size={16} />
           {(paymentMethodFilter !== 'all' || creatorFilter !== 'all') && (
             <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 ml-1.5"></span>
           )}
         </button>

         <div className="flex bg-slate-100 p-1 rounded-2xl gap-1">
            <FilterBtn active={filterType === 'all'} onClick={() => setFilterType('all')} icon={<Calendar size={14} />} />
            <FilterBtn active={filterType === 'expense'} onClick={() => setFilterType('expense')} icon={<ArrowDownLeft size={14} className="text-rose-500" />} />
            <FilterBtn active={filterType === 'income'} onClick={() => {
              setFilterType('income')
              setPaymentMethodFilter('all')
            }} icon={<ArrowUpRight size={14} className="text-emerald-500" />} />
         </div>
      </div>

      {/* Advanced Filters Panel */}
      {showAdvancedFilters && (
        <div className="bg-slate-50/50 border border-slate-100 p-4 rounded-3xl mb-8 space-y-4 animate-in slide-in-from-top-2 duration-200">
          {/* Payment Method Filter - Mobile Optimized */}
          {filterType !== 'income' && (
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide -mx-2 px-2">
               <span className="text-[10px] font-black text-slate-400 uppercase tracking-tight ml-2">Pagamento:</span>
               <PaymentChip active={paymentMethodFilter === 'all'} onClick={() => setPaymentMethodFilter('all')} label="Todos" />
               <PaymentChip active={paymentMethodFilter === 'Pix'} onClick={() => setPaymentMethodFilter('Pix')} label="Pix" />
               <PaymentChip active={paymentMethodFilter === 'Débito'} onClick={() => setPaymentMethodFilter('Débito')} label="Débito" />
               <PaymentChip active={paymentMethodFilter === 'Crédito'} onClick={() => setPaymentMethodFilter('Crédito')} label="Crédito" />
            </div>
          )}

          {/* Filtro por Responsável */}
          {creators.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide -mx-2 px-2">
               <span className="text-[10px] font-black text-slate-400 uppercase tracking-tight ml-2">Responsável:</span>
               <PaymentChip active={creatorFilter === 'all'} onClick={() => setCreatorFilter('all')} label="Todos" />
               {creators.map(creator => (
                 <PaymentChip 
                   key={creator} 
                   active={creatorFilter === creator} 
                   onClick={() => setCreatorFilter(creator)} 
                   label={creator} 
                 />
               ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-8">
        {sortedDates.map(dateKey => (
           <div key={dateKey}>
              <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
                 <span className="w-1 h-1 rounded-full bg-indigo-600"></span>
                 {format(new Date(dateKey + 'T12:00:00'), "EEEE, d 'de' MMMM", { locale: ptBR })}
              </h3>
              <div className="space-y-3">
                 {groupedTransactions[dateKey].map((t: any) => (
                    <TransactionRow 
                      key={t.id} 
                      transaction={t}
                      categories={categories}
                      onEdit={() => {
                        setEditingTransaction(t)
                        setIsAddOpen(true)
                      }}
                    />
                 ))}
              </div>
           </div>
        ))}

        {sortedDates.length === 0 && (
          <div className="text-center py-12">
            <p className="text-sm text-slate-400">Nenhum lançamento encontrado.</p>
          </div>
        )}
      </div>

      {/* Local Add Transaction Button */}
      <div className="fixed bottom-28 md:bottom-10 right-6 z-40">
        <button 
          onClick={() => setIsAddOpen(true)}
          className="bg-indigo-600 text-white p-4 md:px-6 md:py-4 rounded-2xl md:rounded-full shadow-2xl shadow-indigo-600/40 hover:bg-slate-900 transition-all active:scale-95 flex items-center gap-3 group"
        >
          <Plus size={24} />
          <span className="hidden md:block font-bold">Novo Lançamento</span>
        </button>
      </div>

      {isAddOpen && (
        <AddTransaction 
          onClose={() => {
            setIsAddOpen(false)
            setEditingTransaction(null)
          }} 
          editingTransaction={editingTransaction}
        />
      )}
    </div>
  )
}

function FilterBtn({ active, icon, onClick }: any) {
   return (
      <button 
        onClick={onClick}
        className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${active ? 'bg-white shadow-sm text-slate-900 border border-slate-100' : 'text-slate-400'}`}
      >
         {icon}
      </button>
   )
}

function PaymentChip({ active, label, onClick }: any) {
  return (
    <button 
      onClick={onClick}
      className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-tight transition-all border whitespace-nowrap ${
        active 
          ? 'bg-indigo-600 border-indigo-600 text-white shadow-md shadow-indigo-200' 
          : 'bg-white border-slate-100 text-slate-400 hover:border-indigo-200'
      }`}
    >
      {label}
    </button>
  )
}

function TransactionRow({ transaction, categories, onEdit }: { transaction: any, categories: any[], onEdit: () => void }) {
  const isIncome = transaction.type === 'income'
  const category = categories?.find(c => c.id === transaction.category_id || c.name === transaction.category)
  const categoryIcon = category?.icon || '📁'
  const categoryName = category?.name || transaction.category || 'Geral'

  return (
    <div 
      onClick={onEdit}
      className="bg-white p-4 rounded-2xl border border-slate-100 flex items-center justify-between shadow-sm hover:shadow-md transition-all active:scale-[0.98] cursor-pointer"
    >
      <div className="flex items-center gap-3">
        <span className="text-lg">{categoryIcon}</span>
        <div>
           <p className="text-xs font-bold text-slate-700 leading-tight">{transaction.description}</p>
           <div className="flex items-center gap-2 mt-0.5">
              <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tight">{categoryName}</p>
              {!isIncome && transaction.payment_method && (
                 <>
                   <span className="w-1 h-1 rounded-full bg-slate-200"></span>
                   <p className="text-[8px] font-black text-indigo-400 uppercase tracking-tighter bg-indigo-50 px-1 rounded">{transaction.payment_method}</p>
                 </>
              )}
              {transaction.created_by && (
                 <>
                   <span className="w-1 h-1 rounded-full bg-slate-200"></span>
                   <p className="text-[8px] font-bold text-slate-400 uppercase tracking-tighter bg-slate-100 px-1 rounded">{transaction.created_by.split(' ')[0]}</p>
                 </>
              )}
           </div>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <div className="text-right">
           <p className={`text-xs font-black whitespace-nowrap ${isIncome ? 'text-emerald-600' : 'text-slate-900'}`}>
              {isIncome ? '+' : '-'}{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(transaction.amount)}
           </p>
        </div>
      </div>
    </div>
  )
}
