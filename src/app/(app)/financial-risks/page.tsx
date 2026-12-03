import { redirect } from 'next/navigation'

// Financial Risks is hidden, not deleted: the UI lives in
// components/modules/FinancialRisksClient and the data in financial_risks.
export default function FinancialRisksPage() {
  redirect('/dashboard')
}
