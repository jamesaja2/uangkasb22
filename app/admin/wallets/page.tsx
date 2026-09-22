import { getWalletsSummary } from "@/app/actions/admin"
import WalletsClient from "./wallets-client"

export default async function WalletsPage() {
  const summary = await getWalletsSummary()
  return <WalletsClient initialSummary={summary} />
}
