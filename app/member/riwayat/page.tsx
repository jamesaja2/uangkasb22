import { getMyInvoices } from "@/app/actions/member"
import { StatusBadge } from "@/components/status-badge"
import { formatRupiah, getInvoiceTitle } from "@/lib/utils"
import { format } from "date-fns"
import { id } from "date-fns/locale"

export default async function RiwayatPage() {
  const rows = await getMyInvoices()
  const paid = rows.filter((r) => r.invoice.status === "paid")

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">Riwayat Pembayaran</h1>
        <p className="text-muted-foreground text-sm mt-0.5">
          {paid.length} transaksi pembayaran tercatat
        </p>
      </div>

      <div className="bg-card rounded-2xl border border-border overflow-hidden">
        {paid.length === 0 ? (
          <div className="py-16 text-center">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-muted mb-3">
              <svg className="w-6 h-6 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
              </svg>
            </div>
            <p className="text-sm font-medium text-foreground">Belum ada pembayaran</p>
            <p className="text-xs text-muted-foreground mt-1">Riwayat pembayaran Anda akan muncul di sini</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {paid.map(({ invoice, period }) => (
              <div key={invoice.id} className="px-5 py-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex-shrink-0 w-9 h-9 rounded-lg bg-green-100 flex items-center justify-center">
                    <svg className="w-4 h-4 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/>
                    </svg>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {getInvoiceTitle(invoice, period)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {invoice.paidAt
                        ? format(new Date(invoice.paidAt), "d MMM yyyy, HH:mm", { locale: id })
                        : "—"}
                      {" · "}
                      <span className="capitalize">
                        {invoice.paymentMethod === "cash" ? "Tunai" : "QRIS"}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-sm font-bold text-foreground">
                    {formatRupiah(
                      invoice.baseAmount +
                        invoice.penaltyAmount +
                        (invoice.paymentMethod === "qris" ? invoice.mdrAmount : 0)
                    )}
                  </p>
                  {(invoice.penaltyAmount > 0 || (invoice.paymentMethod === "qris" && invoice.mdrAmount > 0)) && (
                    <p className="text-xs text-muted-foreground">
                      {[
                        invoice.penaltyAmount > 0 ? `denda ${formatRupiah(invoice.penaltyAmount)}` : null,
                        invoice.paymentMethod === "qris" && invoice.mdrAmount > 0
                          ? `MDR ${formatRupiah(invoice.mdrAmount)}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" + ")}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
