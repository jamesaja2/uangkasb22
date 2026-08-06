import { getExpenses } from "@/app/actions/admin"
import ExpensesClient from "./expenses-client"

export default async function ExpensesPage() {
  const initialExpenses = await getExpenses()
  return <ExpensesClient initialExpenses={initialExpenses} />
}
