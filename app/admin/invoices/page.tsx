import { getInvoicesWithPeriod, getBillingPeriods, getMembers } from "@/app/actions/admin"
import InvoicesClient from "./invoices-client"

export const dynamic = "force-dynamic"

export default async function InvoicesPage() {
  const [invoices, periods, members] = await Promise.all([
    getInvoicesWithPeriod(),
    getBillingPeriods(),
    getMembers(),
  ])
  return <InvoicesClient initialInvoices={invoices} initialPeriods={periods} members={members} />
}
