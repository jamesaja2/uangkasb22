import { getInvoicesWithPeriod } from "@/app/actions/admin"
import InvoicesClient from "./invoices-client"

export default async function InvoicesPage() {
  const invoices = await getInvoicesWithPeriod()
  return <InvoicesClient initialInvoices={invoices} />
}
