// Os dados agora são carregados uma única vez em <FinanceDataProvider> e
// compartilhados por todas as telas. Este hook continua existindo para
// as telas não precisarem mudar.
export { useFinanceDataContext as useFinanceData } from '../contexts/FinanceDataContext'
