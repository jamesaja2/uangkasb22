import { getMemberFinancialTransparency } from "@/app/actions/member"
import KasClient from "./kas-client"

export default async function MemberKasPage() {
  const data = await getMemberFinancialTransparency()
  return <KasClient data={data} />
}
