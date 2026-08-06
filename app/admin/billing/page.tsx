import { getBillingPeriods } from "@/app/actions/admin"
import BillingClient from "./billing-client"

export default async function BillingPage() {
  const periods = await getBillingPeriods()
  return <BillingClient initialPeriods={periods} />
}
