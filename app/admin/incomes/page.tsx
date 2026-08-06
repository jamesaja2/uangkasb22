import { getOtherIncomes } from "@/app/actions/admin"
import IncomesClient from "./incomes-client"

export default async function IncomesPage() {
  const initialIncomes = await getOtherIncomes()
  return <IncomesClient initialIncomes={initialIncomes} />
}
