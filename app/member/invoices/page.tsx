import { getMyInvoices } from "@/app/actions/member"
import { InvoiceListClient } from "./invoice-list-client"

export default async function MemberInvoicesPage() {
  const rows = await getMyInvoices()

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">Tagihan Saya</h1>
        <p className="text-muted-foreground text-sm mt-0.5">Riwayat semua tagihan iuran Anda</p>
      </div>

      <InvoiceListClient rows={rows} />
    </div>
  )
}
