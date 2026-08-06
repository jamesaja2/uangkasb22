"use client"

import { useState, useTransition, useEffect } from "react"
import { markAsPaidCash, applyPenalties, sendReminderEmails } from "@/app/actions/admin"
import { useRouter } from "next/navigation"
import { StatusBadge } from "@/components/status-badge"
import type { Invoice, BillingPeriod, Member } from "@/lib/db/schema"

const MONTHS_ID = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"]

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n)
}

type Row = { invoice: Invoice; period: BillingPeriod | null; member?: Member | null }

export default function InvoicesClient({ initialInvoices }: { initialInvoices: Row[] }) {
  const [invoices, setInvoices] = useState<Row[]>(initialInvoices)
  const [filter, setFilter] = useState<"all" | "unpaid" | "overdue" | "paid">("all")
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("all")
  const [isPending, startTransition] = useTransition()
  const [toast, setToast] = useState<string | null>(null)
  const [cashModal, setCashModal] = useState<Row | null>(null)
  const [cashNote, setCashNote] = useState("")
  const router = useRouter()

  useEffect(() => {
    setInvoices(initialInvoices)
  }, [initialInvoices])

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 3500)
  }

  const availablePeriods = Array.from(
    new Map(
      invoices
        .filter((r) => r.period !== null)
        .map((r) => [r.period!.id, r.period!])
    ).values()
  ).sort((a, b) => b.year - a.year || b.month - a.month)

  const filtered = invoices.filter((r) => {
    const matchStatus = filter === "all" || r.invoice.status === filter
    const matchPeriod = selectedPeriodId === "all" || r.invoice.billingPeriodId === selectedPeriodId
    return matchStatus && matchPeriod
  })

  async function handleMarkCash() {
    if (!cashModal) return
    const targetId = cashModal.invoice.id
    // Optimistic instant update in 0ms!
    setInvoices(prev => prev.map(r => r.invoice.id === targetId ? {
      ...r,
      invoice: { ...r.invoice, status: "paid" as any, paymentMethod: "cash" }
    } : r))
    setCashModal(null)
    setCashNote("")
    showToast("⚡ Tagihan berhasil ditandai sebagai lunas (cash)!")

    startTransition(async () => {
      try {
        await markAsPaidCash(targetId, cashNote)
        router.refresh()
      } catch (e: any) {
        showToast("Error: " + e.message)
        setInvoices(initialInvoices)
      }
    })
  }

  async function handleApplyPenalties() {
    if (!confirm("Hitung dan terapkan denda untuk semua tagihan yang terlambat?")) return
    startTransition(async () => {
      const result = await applyPenalties()
      showToast(`Denda berhasil diterapkan ke ${result.updated} tagihan.`)
      router.refresh()
    })
  }

  async function handleSendReminders() {
    const periodObj = availablePeriods.find(p => p.id === selectedPeriodId)
    const periodLabel = periodObj ? `Periode ${MONTHS_ID[periodObj.month - 1]} ${periodObj.year}` : "Semua Periode"
    if (!confirm(`Kirim email reminder ke anggota yang belum bayar / terlambat pada [${periodLabel}]?`)) return
    showToast(`⏳ Mengirim email reminder (${periodLabel}) via SMTP...`)
    startTransition(async () => {
      try {
        const result = await sendReminderEmails({ billingPeriodId: selectedPeriodId })
        showToast(`✔ Berhasil mengirim ${result.sent} email reminder untuk ${periodLabel}!` + (result.error ? ` (Sebagian gagal: ${result.error})` : ""))
        router.refresh()
      } catch (e: any) {
        showToast("❌ " + (e.message || String(e)))
      }
    })
  }

  return (
    <div className="space-y-6">
      {/* Toast */}
      {toast && (
        <div className="fixed top-4 right-4 z-50 bg-foreground text-background px-4 py-3 rounded-xl shadow-lg text-sm font-medium max-w-sm">
          {toast}
        </div>
      )}

      {/* Cash confirm modal */}
      {cashModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
          <div className="bg-card rounded-2xl border border-border shadow-xl w-full max-w-md p-6">
            <h2 className="font-heading font-bold text-lg text-foreground mb-1">Konfirmasi Pembayaran Cash</h2>
            <p className="text-sm text-muted-foreground mb-5">
              Tandai tagihan <strong>{cashModal.member?.name || cashModal.invoice.memberEmail.split("@")[0]}</strong> sebagai lunas dengan metode tunai.
            </p>
            <div className="bg-muted rounded-xl p-4 mb-5 space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Iuran Pokok</span>
                <span className="font-semibold">{formatRupiah(cashModal.invoice.baseAmount)}</span>
              </div>
              {cashModal.invoice.penaltyAmount > 0 && (
                <div className="flex justify-between">
                  <span className="text-red-500">Denda</span>
                  <span className="font-semibold text-red-500">+ {formatRupiah(cashModal.invoice.penaltyAmount)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 mt-1">
                <span className="font-semibold">Total Diterima</span>
                <span className="font-bold text-foreground">{formatRupiah(cashModal.invoice.baseAmount + cashModal.invoice.penaltyAmount)}</span>
              </div>
            </div>
            <div className="mb-5">
              <label className="block text-sm font-medium text-foreground mb-1.5">Catatan (opsional)</label>
              <input type="text" value={cashNote} onChange={(e) => setCashNote(e.target.value)}
                placeholder="Cth: Dibayar saat rapat"
                className="w-full border border-input rounded-lg px-3 py-2.5 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" />
            </div>
            <div className="flex gap-3">
              <button onClick={() => { setCashModal(null); setCashNote("") }}
                className="flex-1 border border-border text-foreground font-semibold py-2.5 rounded-xl hover:bg-muted text-sm">Batal</button>
              <button onClick={handleMarkCash} disabled={isPending}
                className="flex-1 bg-green-600 text-white font-semibold py-2.5 rounded-xl hover:opacity-90 disabled:opacity-60 text-sm">
                {isPending ? "Menyimpan..." : "Konfirmasi Lunas"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">Tagihan</h1>
          <p className="text-muted-foreground text-sm mt-1">{filtered.length} tagihan</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={handleApplyPenalties} disabled={isPending}
            className="flex items-center gap-1.5 border border-border bg-card text-foreground font-semibold px-3 py-2 rounded-xl hover:bg-muted transition-colors text-sm disabled:opacity-60">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
            </svg>
            Terapkan Denda
          </button>
          <button onClick={handleSendReminders} disabled={isPending}
            className="flex items-center gap-1.5 border border-border bg-card text-foreground font-semibold px-3 py-2 rounded-xl hover:bg-muted transition-colors text-sm disabled:opacity-60">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>
            </svg>
            Kirim Reminder ({selectedPeriodId === "all" ? "Semua Periode" : "Periode Terpilih"})
          </button>
        </div>
      </div>

      {/* Filter tabs & Period selector */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-muted/40 p-2 rounded-2xl border border-border">
        <div className="flex gap-1 p-1 bg-muted rounded-xl w-fit">
          {(["all", "unpaid", "overdue", "paid"] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                filter === f ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}>
              {{ all: "Semua", unpaid: "Belum Bayar", overdue: "Terlambat", paid: "Lunas" }[f]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 px-2">
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Filter Periode & Reminder:</label>
          <select
            value={selectedPeriodId}
            onChange={(e) => setSelectedPeriodId(e.target.value)}
            className="border border-input rounded-xl px-3 py-1.5 text-sm bg-card text-foreground font-bold focus:outline-none focus:ring-2 focus:ring-ring transition-all shadow-sm"
          >
            <option value="all">📅 Semua Periode (Gabungan)</option>
            {availablePeriods.map((p) => (
              <option key={p.id} value={p.id}>
                📅 {MONTHS_ID[p.month - 1]} {p.year}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-card rounded-2xl border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Anggota</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Periode</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Iuran</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Denda</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Total</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Status</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 && (
                <tr><td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">Tidak ada tagihan.</td></tr>
              )}
              {filtered.map(({ invoice, period, member }) => (
                <tr key={invoice.id} className="hover:bg-muted/30 transition-colors">
                  <td className="px-6 py-3 font-semibold text-foreground">
                    {member?.name || invoice.memberEmail.split("@")[0]}
                  </td>
                  <td className="px-6 py-3 text-muted-foreground">
                    {period ? `${MONTHS_ID[(period.month ?? 1) - 1]} ${period.year}` : "-"}
                  </td>
                  <td className="px-6 py-3">{formatRupiah(invoice.baseAmount)}</td>
                  <td className="px-6 py-3 text-red-500">
                    {invoice.penaltyAmount > 0 ? `+ ${formatRupiah(invoice.penaltyAmount)}` : "-"}
                  </td>
                  <td className="px-6 py-3 font-semibold">{formatRupiah(invoice.baseAmount + invoice.penaltyAmount)}</td>
                  <td className="px-6 py-3"><StatusBadge status={invoice.status} /></td>
                  <td className="px-6 py-3">
                    {invoice.status !== "paid" ? (
                      <button
                        onClick={() => setCashModal({ invoice, period, member })}
                        className="inline-flex items-center gap-1 text-xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 px-3 py-1.5 rounded-xl font-semibold hover:bg-emerald-500/20 transition-all shadow-sm"
                        title="Centang Lunas via Pembayaran Cash/Tunai"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                        Centang Lunas (Cash)
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground capitalize">
                        ✔ Lunas ({invoice.paymentMethod || "online"})
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
