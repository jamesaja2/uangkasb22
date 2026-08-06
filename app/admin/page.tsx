import { getAdminDashboardStats, getInvoicesWithPeriod } from "@/app/actions/admin"
import { StatCard } from "@/components/stat-card"
import { StatusBadge } from "@/components/status-badge"
import { format } from "date-fns"
import { id as localeId } from "date-fns/locale"
import Link from "next/link"
import { DashboardRecentInvoices } from "./dashboard-recent-invoices"

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n)
}

const MONTHS_ID = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"]

export default async function AdminDashboard() {
  const [stats, recentInvoices] = await Promise.all([
    getAdminDashboardStats(),
    getInvoicesWithPeriod(),
  ])

  const recent = recentInvoices.slice(0, 8)

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">Dashboard</h1>
        <p className="text-muted-foreground text-sm mt-1">Ringkasan kondisi kas saat ini</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Anggota"
          value={stats.totalMembers}
          accent="default"
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/>
              <path strokeLinecap="round" strokeLinejoin="round" d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>
            </svg>
          }
        />
        <StatCard
          label="Sudah Bayar"
          value={stats.totalPaid}
          accent="success"
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>
            </svg>
          }
        />
        <StatCard
          label="Belum Bayar"
          value={stats.totalUnpaid}
          accent="warning"
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/>
            </svg>
          }
        />
        <StatCard
          label="Terlambat"
          value={stats.totalOverdue}
          accent="danger"
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
            </svg>
          }
        />
      </div>

      {/* Financial summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card rounded-2xl border border-border p-6 shadow-sm">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Total Pemasukan</p>
          <p className="font-heading text-2xl font-bold text-emerald-600">{formatRupiah(stats.totalCollected)}</p>
          <p className="text-xs text-muted-foreground mt-1">Iuran: {formatRupiah(stats.totalInvoiceIncome || 0)} | Lainnya: {formatRupiah(stats.totalOtherIncome || 0)}</p>
        </div>
        <div className="bg-card rounded-2xl border border-border p-6 shadow-sm">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Total Pengeluaran</p>
          <p className="font-heading text-2xl font-bold text-amber-600">{formatRupiah(stats.totalExpenses || 0)}</p>
          <p className="text-xs text-muted-foreground mt-1">Operasional &amp; belanja kas</p>
        </div>
        <div className="bg-gradient-to-br from-primary/10 via-primary/5 to-transparent border border-primary/20 rounded-2xl p-6 shadow-sm">
          <p className="text-xs font-bold text-primary uppercase tracking-wide mb-1">Saldo Kas Bersih</p>
          <p className="font-heading text-2xl font-extrabold text-foreground">{formatRupiah(stats.netBalance || 0)}</p>
          <p className="text-xs text-muted-foreground mt-1">Pemasukan dikurangi pengeluaran</p>
        </div>
        <div className="bg-card rounded-2xl border border-border p-6 shadow-sm">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Total Tertunggak</p>
          <p className="font-heading text-2xl font-bold text-rose-600">{formatRupiah(stats.totalPending)}</p>
          <p className="text-xs text-muted-foreground mt-1">Belum dibayar &amp; terlambat</p>
        </div>
      </div>

      {/* Recent invoices with interactive quick Cash marking */}
      <DashboardRecentInvoices recent={recent} />
    </div>
  )
}
