import { getMyInvoices } from "@/app/actions/member"
import { StatusBadge } from "@/components/status-badge"
import { formatRupiah, formatBulan } from "@/lib/utils"
import Link from "next/link"
import { format } from "date-fns"
import { id } from "date-fns/locale"

export default async function MemberInvoicesPage() {
  const rows = await getMyInvoices()

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">Tagihan Saya</h1>
        <p className="text-muted-foreground text-sm mt-0.5">Riwayat semua tagihan iuran Anda</p>
      </div>

      <div className="bg-card rounded-2xl border border-border overflow-hidden">
        {rows.length === 0 ? (
          <div className="py-16 text-center">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-muted mb-3">
              <svg className="w-6 h-6 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
              </svg>
            </div>
            <p className="text-sm font-medium text-foreground">Belum ada tagihan</p>
            <p className="text-xs text-muted-foreground mt-1">Admin belum membuat tagihan untuk Anda</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {rows.map(({ invoice, period }) => (
              <Link
                key={invoice.id}
                href={`/member/invoices/${invoice.id}`}
                className="flex items-center justify-between px-5 py-4 hover:bg-secondary/50 transition-colors gap-4"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-foreground">
                    {period ? formatBulan(period.month, period.year) : "—"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Jatuh tempo:{" "}
                    {period
                      ? format(new Date(period.dueDate), "d MMMM yyyy", { locale: id })
                      : "—"}
                  </p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-sm font-bold text-foreground">{formatRupiah(invoice.totalAmount)}</p>
                  {invoice.penaltyAmount > 0 && (
                    <p className="text-xs text-red-500">+denda {formatRupiah(invoice.penaltyAmount)}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <StatusBadge status={invoice.status as any} />
                  <svg className="w-4 h-4 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/>
                  </svg>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
