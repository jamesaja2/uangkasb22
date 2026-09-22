import { getMyStats, getMyInvoices, getMemberFinancialTransparency } from "@/app/actions/member"
import { StatCard } from "@/components/stat-card"
import { StatusBadge } from "@/components/status-badge"
import { formatRupiah, formatBulan } from "@/lib/utils"
import Link from "next/link"

export default async function MemberDashboardPage() {
  const [stats, invoices, finData] = await Promise.all([
    getMyStats(), 
    getMyInvoices(), 
    getMemberFinancialTransparency()
  ])

  // Latest 3 invoices
  const recent = invoices.slice(0, 3)
  const latestUnpaid = invoices.find(
    (r) => r.invoice.status === "unpaid" || r.invoice.status === "overdue"
  )

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">
            Halo, {stats.member.name || stats.member.email.split("@")[0]}
          </h1>
          <p className="text-muted-foreground text-sm mt-0.5">Ringkasan iuran dan status keuangan kas</p>
        </div>
      </div>

      {/* Saldo Kas Banner */}
      <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white rounded-2xl p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold tracking-widest uppercase text-emerald-200">Saldo Kas Bersih Saat Ini</span>
          <p className="font-heading text-2xl font-extrabold mt-1">{formatRupiah(finData.saldoKas)}</p>
          <p className="text-xs text-emerald-100/90 mt-0.5">
            Dompet QRIS: <span className="font-bold text-white">{formatRupiah(finData.qrisBalance ?? 0)}</span> • Kas Tunai: <span className="font-bold text-white">{formatRupiah(finData.cashBalance ?? 0)}</span>
          </p>
        </div>
        <Link
          href="/member/kas"
          className="shrink-0 bg-white/10 hover:bg-white/20 text-white border border-white/30 text-xs font-bold px-4 py-2.5 rounded-xl transition-colors inline-flex items-center gap-2 shadow-sm"
        >
          <span>Lihat Rincian & Pengeluaran</span>
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </Link>
      </div>

      {/* Outstanding alert */}
      {latestUnpaid && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center mt-0.5">
              <svg className="w-4 h-4 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
              </svg>
            </div>
            <div>
              <p className="text-sm font-semibold text-amber-800">
                Tagihan Belum Lunas —{" "}
                {latestUnpaid.period
                  ? formatBulan(latestUnpaid.period.month, latestUnpaid.period.year)
                  : ""}
              </p>
              <p className="text-xs text-amber-700 mt-0.5">
                Total: {formatRupiah(latestUnpaid.invoice.totalAmount + latestUnpaid.invoice.mdrAmount)}
                {latestUnpaid.invoice.penaltyAmount > 0 && (
                  <span className="ml-1">(termasuk denda {formatRupiah(latestUnpaid.invoice.penaltyAmount)})</span>
                )}
              </p>
            </div>
          </div>
          <Link
            href={`/member/invoices/${latestUnpaid.invoice.id}`}
            className="flex-shrink-0 text-xs font-semibold text-amber-800 bg-amber-100 hover:bg-amber-200 px-3 py-1.5 rounded-lg transition-colors"
          >
            Bayar Sekarang
          </Link>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Sudah Dibayar"
          value={stats.paid}
          sub="periode"
          accent="success"
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>
            </svg>
          }
        />
        <StatCard
          label="Belum Lunas"
          value={stats.unpaid + stats.overdue}
          sub="tagihan"
          accent={stats.unpaid + stats.overdue > 0 ? "warning" : "default"}
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01"/>
            </svg>
          }
        />
        <StatCard
          label="Total Terbayar"
          value={formatRupiah(stats.totalPaid)}
          accent="success"
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1"/>
            </svg>
          }
        />
        <StatCard
          label="Tunggakan"
          value={formatRupiah(stats.totalOutstanding)}
          accent={stats.totalOutstanding > 0 ? "danger" : "default"}
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 17h8m0 0V9m0 8l-8-8-4 4-6-6"/>
            </svg>
          }
        />
      </div>

      {/* Recent invoices */}
      <div className="bg-card rounded-2xl border border-border overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <h2 className="font-heading font-bold text-foreground">Tagihan Terbaru</h2>
          <Link href="/member/invoices" className="text-xs text-primary font-semibold hover:underline">
            Lihat Semua
          </Link>
        </div>
        {recent.length === 0 ? (
          <div className="px-5 py-10 text-center text-muted-foreground text-sm">
            Belum ada tagihan
          </div>
        ) : (
          <div className="divide-y divide-border">
            {recent.map(({ invoice, period }) => (
              <Link
                key={invoice.id}
                href={`/member/invoices/${invoice.id}`}
                className="flex items-center justify-between px-5 py-4 hover:bg-secondary/50 transition-colors"
              >
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {period ? formatBulan(period.month, period.year) : "—"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {formatRupiah(invoice.baseAmount)}
                    {invoice.penaltyAmount > 0 && (
                      <span className="text-red-500"> + denda {formatRupiah(invoice.penaltyAmount)}</span>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-3">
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
