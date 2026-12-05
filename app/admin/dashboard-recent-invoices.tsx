"use client"

import { useState, useTransition, useEffect } from "react"
import { markAsPaidManual } from "@/app/actions/admin"
import { useRouter } from "next/navigation"
import { StatusBadge } from "@/components/status-badge"
import Link from "next/link"
import type { Invoice, BillingPeriod, Member } from "@/lib/db/schema"

const MONTHS_ID = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"]

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n)
}

type Row = { invoice: Invoice; period: BillingPeriod | null; member?: Member | null }

export function DashboardRecentInvoices({ recent }: { recent: Row[] }) {
  const [rows, setRows] = useState(recent)
  const [isPending, startTransition] = useTransition()
  const [toast, setToast] = useState<string | null>(null)
  const [cashModal, setCashModal] = useState<Row | null>(null)
  const [payMethod, setPayMethod] = useState<"cash" | "qris">("cash")
  const [waivePenalty, setWaivePenalty] = useState(false)
  const [cashNote, setCashNote] = useState("")
  const router = useRouter()

  useEffect(() => {
    setRows(recent)
  }, [recent])

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 3500)
  }

  function openPayModal(row: Row) {
    setCashModal(row)
    setPayMethod("cash")
    setWaivePenalty(false)
    setCashNote("")
  }

  async function handleMarkCash() {
    if (!cashModal) return
    const targetId = cashModal.invoice.id
    const finalPenalty = waivePenalty ? 0 : cashModal.invoice.penaltyAmount
    const methodLabel = payMethod === "qris" ? "QRIS" : "Cash"
    const noteToSend = cashNote
    const methodToSend = payMethod
    const waiveToSend = waivePenalty

    // Optimistic instant update in 0ms!
    setRows(prev => prev.map(r => r.invoice.id === targetId ? {
      ...r,
      invoice: {
        ...r.invoice,
        status: "paid" as any,
        paymentMethod: methodToSend,
        penaltyAmount: finalPenalty,
        totalAmount: r.invoice.baseAmount + finalPenalty,
      }
    } : r))
    setCashModal(null)
    setCashNote("")
    showToast(`⚡ Tagihan berhasil dicentang lunas (${methodLabel}${waiveToSend ? ", tanpa denda" : ""})!`)

    startTransition(async () => {
      try {
        await markAsPaidManual(targetId, {
          method: methodToSend,
          waivePenalty: waiveToSend,
          note: noteToSend,
        })
        router.refresh()
      } catch (e: any) {
        showToast("Error: " + e.message)
        setRows(recent)
      }
    })
  }

  return (
    <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-sm">
      {toast && (
        <div className="fixed top-4 right-4 z-50 bg-foreground text-background px-4 py-3 rounded-xl shadow-lg text-sm font-medium animate-in fade-in slide-in-from-top-2 duration-200">
          {toast}
        </div>
      )}

      {cashModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-card rounded-2xl border border-border shadow-xl w-full max-w-md p-6">
            <h2 className="font-heading font-bold text-lg text-foreground mb-1">Konfirmasi Pembayaran Lunas</h2>
            <p className="text-sm text-muted-foreground mb-4">
              Tandai pembayaran lunas untuk anggota <strong>{cashModal.member?.name || cashModal.invoice.memberEmail.split("@")[0]}</strong>.
            </p>
            <div className="mb-4">
              <label className="block text-sm font-medium text-foreground mb-1.5">Metode Pembayaran</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPayMethod("cash")}
                  className={`py-2 px-3 rounded-xl text-sm font-semibold border transition-all ${
                    payMethod === "cash"
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                      : "bg-background text-foreground border-border hover:bg-muted"
                  }`}
                >
                  💵 Cash (Tunai)
                </button>
                <button
                  type="button"
                  onClick={() => setPayMethod("qris")}
                  className={`py-2 px-3 rounded-xl text-sm font-semibold border transition-all ${
                    payMethod === "qris"
                      ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                      : "bg-background text-foreground border-border hover:bg-muted"
                  }`}
                >
                  📱 QRIS
                </button>
              </div>
            </div>
            <div className="bg-muted rounded-xl p-4 mb-4 space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Nominal Pokok</span>
                <span className="font-semibold">{formatRupiah(cashModal.invoice.baseAmount)}</span>
              </div>
              {cashModal.invoice.penaltyAmount > 0 && (
                <div className="flex justify-between">
                  <span className={waivePenalty ? "text-muted-foreground line-through" : "text-red-500"}>Denda Terlambat</span>
                  <span className={waivePenalty ? "font-semibold text-emerald-600" : "font-semibold text-red-500"}>
                    {waivePenalty ? "Rp 0 (Dihapuskan)" : `+ ${formatRupiah(cashModal.invoice.penaltyAmount)}`}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 mt-1">
                <span className="font-semibold">Total Dibayar ({payMethod === "qris" ? "QRIS" : "Cash"})</span>
                <span className="font-bold text-emerald-600">
                  {formatRupiah(cashModal.invoice.baseAmount + (waivePenalty ? 0 : cashModal.invoice.penaltyAmount))}
                </span>
              </div>
            </div>
            {cashModal.invoice.penaltyAmount > 0 && (
              <label className="flex items-start gap-2.5 p-3 mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={waivePenalty}
                  onChange={(e) => setWaivePenalty(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-amber-600"
                />
                <div className="text-xs">
                  <div className="font-semibold text-foreground">Centang Lunas Tanpa Denda</div>
                  <div className="text-muted-foreground mt-0.5">
                    Hapus denda {formatRupiah(cashModal.invoice.penaltyAmount)} jika anggota sudah bayar sebelum jatuh tempo.
                  </div>
                </div>
              </label>
            )}
            <div className="mb-5">
              <label className="block text-sm font-medium text-foreground mb-1.5">Catatan (opsional)</label>
              <input
                type="text"
                value={cashNote}
                onChange={(e) => setCashNote(e.target.value)}
                placeholder={payMethod === "qris" ? "Cth: Bukti QRIS sudah dicek" : "Cth: Diterima langsung saat pertemuan"}
                className="w-full border border-input rounded-xl px-3.5 py-2.5 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => { setCashModal(null); setCashNote("") }}
                className="flex-1 border border-border text-foreground font-semibold py-2.5 rounded-xl hover:bg-muted text-sm transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleMarkCash}
                disabled={isPending}
                className={`flex-1 text-white font-semibold py-2.5 rounded-xl disabled:opacity-60 text-sm transition-colors shadow-sm ${
                  payMethod === "qris" ? "bg-blue-600 hover:bg-blue-700" : "bg-emerald-600 hover:bg-emerald-700"
                }`}
              >
                {isPending ? "Menyimpan..." : `✔ Lunas (${payMethod === "qris" ? "QRIS" : "Cash"})`}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between px-6 py-4 border-b border-border">
        <div>
          <h2 className="font-heading font-bold text-base text-foreground">Tagihan &amp; Pembayaran Terbaru</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Centang lunas dengan satu klik bila anggota membayar cash/offline</p>
        </div>
        <Link href="/admin/invoices" className="text-xs text-primary hover:underline font-semibold flex items-center gap-1">
          Kelola Semua Tagihan
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </Link>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nama Anggota</th>
              <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Periode</th>
              <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Total</th>
              <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Status</th>
              <th className="text-right px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Aksi Cepat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-6 py-10 text-center text-muted-foreground text-sm">
                  Belum ada tagihan. Generate tagihan di menu <Link href="/admin/billing" className="text-primary hover:underline font-medium">Generate Tagihan</Link>.
                </td>
              </tr>
            )}
            {rows.map(({ invoice, period, member }) => (
              <tr key={invoice.id} className="hover:bg-muted/30 transition-colors">
                <td className="px-6 py-4 font-semibold text-foreground">
                  {member?.name || invoice.memberEmail.split("@")[0]}
                </td>
                <td className="px-6 py-4 text-muted-foreground">
                  {invoice.isCustom || invoice.billingPeriodId === "custom"
                    ? `✨ ${invoice.title || "Tagihan Khusus"}`
                    : period
                      ? `${MONTHS_ID[(period.month ?? 1) - 1]} ${period.year}`
                      : "-"}
                </td>
                <td className="px-6 py-4 font-bold text-foreground">{formatRupiah(invoice.baseAmount + invoice.penaltyAmount)}</td>
                <td className="px-6 py-4"><StatusBadge status={invoice.status} /></td>
                <td className="px-6 py-4 text-right">
                  {invoice.status !== "paid" ? (
                    <button
                      onClick={() => openPayModal({ invoice, period, member })}
                      className="inline-flex items-center gap-1.5 text-xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 px-3 py-1.5 rounded-xl font-semibold hover:bg-emerald-500/20 transition-all shadow-sm"
                      title="Centang Lunas (Cash / QRIS)"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                      Centang Lunas
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/30">
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                      Lunas ({invoice.paymentMethod || "online"})
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
