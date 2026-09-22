"use client"

import { useState, useTransition, useEffect } from "react"
import { createWalletTransfer } from "@/app/actions/admin"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { id as localeId } from "date-fns/locale"
import type { WalletTransfer } from "@/lib/db/schema"

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n)
}

interface WalletsSummary {
  qris: {
    balance: number
    invoiceIncome: number
    otherIncome: number
    totalIncome: number
    expenses: number
    transfersOut: number
    transfersIn: number
  }
  cash: {
    balance: number
    invoiceIncome: number
    otherIncome: number
    totalIncome: number
    expenses: number
    transfersOut: number
    transfersIn: number
  }
  totalBalance: number
  transfers: WalletTransfer[]
}

export default function WalletsClient({ initialSummary }: { initialSummary: WalletsSummary }) {
  const [summary, setSummary] = useState<WalletsSummary>(initialSummary)
  const [modalOpen, setModalOpen] = useState(false)
  const [fromWallet, setFromWallet] = useState<"cash" | "qris">("qris")
  const [toWallet, setToWallet] = useState<"cash" | "qris">("cash")
  const [amount, setAmount] = useState("")
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0])
  const [notes, setNotes] = useState("")
  const [isPending, startTransition] = useTransition()
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null)
  const router = useRouter()

  useEffect(() => {
    setSummary(initialSummary)
  }, [initialSummary])

  function showToast(message: string, type: "success" | "error" = "success") {
    setToast({ message, type })
    setTimeout(() => setToast(null), 4000)
  }

  function handleSwapDirection() {
    setFromWallet((prev) => (prev === "qris" ? "cash" : "qris"))
    setToWallet((prev) => (prev === "qris" ? "cash" : "qris"))
  }

  async function handleTransferSubmit(e: React.FormEvent) {
    e.preventDefault()
    const numAmount = Number(amount)
    if (isNaN(numAmount) || numAmount <= 0) {
      showToast("Masukkan jumlah nominal transfer yang valid", "error")
      return
    }

    const available = fromWallet === "qris" ? summary.qris.balance : summary.cash.balance
    if (numAmount > available) {
      showToast(`Saldo ${fromWallet.toUpperCase()} tidak mencukupi (${formatRupiah(available)})`, "error")
      return
    }

    startTransition(async () => {
      try {
        await createWalletTransfer({
          fromWallet,
          toWallet,
          amount: numAmount,
          date,
          notes,
        })
        showToast(`Berhasil mentransfer ${formatRupiah(numAmount)} dari ${fromWallet.toUpperCase()} ke ${toWallet.toUpperCase()}`)
        setModalOpen(false)
        setAmount("")
        setNotes("")
        router.refresh()
      } catch (err: any) {
        showToast(err.message || "Gagal melakukan transfer", "error")
      }
    })
  }

  const availableSourceBalance = fromWallet === "qris" ? summary.qris.balance : summary.cash.balance

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg border text-sm font-semibold animate-in fade-in slide-in-from-top-2 ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-300 text-emerald-800"
              : "bg-red-50 border-red-300 text-red-800"
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">Dompet Kas & Mutasi</h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            Pemisahan saldo QRIS (Digital DOKU) vs Kas Tunai (Cash) dan riwayat transfer
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 bg-primary text-primary-foreground font-semibold px-4 py-2.5 rounded-xl hover:bg-primary/90 transition-all shadow-sm text-sm"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
          </svg>
          Transfer Antar Dompet
        </button>
      </div>

      {/* Balance Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Dompet QRIS */}
        <div className="bg-card rounded-2xl border border-border p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                  <rect x="14" y="14" width="7" height="7" rx="1" />
                </svg>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Dompet QRIS</p>
                <h3 className="font-heading text-lg font-bold text-foreground">Digital (DOKU/Bank)</h3>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-200">
              Online
            </span>
          </div>

          <div>
            <span className="text-xs text-muted-foreground">Saldo Tersedia</span>
            <p className="font-heading text-2xl font-extrabold text-blue-600 mt-0.5">
              {formatRupiah(summary.qris.balance)}
            </p>
          </div>

          <div className="border-t border-border pt-3 space-y-1.5 text-xs">
            <div className="flex justify-between text-muted-foreground">
              <span>Total Pemasukan:</span>
              <span className="font-semibold text-foreground">+{formatRupiah(summary.qris.totalIncome)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Total Pengeluaran:</span>
              <span className="font-semibold text-foreground">-{formatRupiah(summary.qris.expenses)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Mutasi Keluar (ke Tunai):</span>
              <span className="font-semibold text-amber-600">-{formatRupiah(summary.qris.transfersOut)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Mutasi Masuk (dari Tunai):</span>
              <span className="font-semibold text-emerald-600">+{formatRupiah(summary.qris.transfersIn)}</span>
            </div>
          </div>
        </div>

        {/* Dompet Tunai */}
        <div className="bg-card rounded-2xl border border-border p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Dompet Kas Tunai</p>
                <h3 className="font-heading text-lg font-bold text-foreground">Cash (Fisik / Kasir)</h3>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
              Fisik
            </span>
          </div>

          <div>
            <span className="text-xs text-muted-foreground">Saldo Tersedia</span>
            <p className="font-heading text-2xl font-extrabold text-emerald-600 mt-0.5">
              {formatRupiah(summary.cash.balance)}
            </p>
          </div>

          <div className="border-t border-border pt-3 space-y-1.5 text-xs">
            <div className="flex justify-between text-muted-foreground">
              <span>Total Pemasukan:</span>
              <span className="font-semibold text-foreground">+{formatRupiah(summary.cash.totalIncome)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Total Pengeluaran:</span>
              <span className="font-semibold text-foreground">-{formatRupiah(summary.cash.expenses)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Mutasi Keluar (ke QRIS):</span>
              <span className="font-semibold text-amber-600">-{formatRupiah(summary.cash.transfersOut)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Mutasi Masuk (dari QRIS):</span>
              <span className="font-semibold text-emerald-600">+{formatRupiah(summary.cash.transfersIn)}</span>
            </div>
          </div>
        </div>

        {/* Total Kas Bersih */}
        <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 text-white rounded-2xl p-5 shadow-sm space-y-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-widest text-slate-300">Total Kas Gabungan</span>
              <span className="px-2 py-0.5 rounded-md bg-white/10 text-white/90 text-xs font-mono">
                QRIS + Tunai
              </span>
            </div>
            <p className="font-heading text-3xl font-black mt-2 tracking-tight">
              {formatRupiah(summary.totalBalance)}
            </p>
            <p className="text-xs text-slate-300/80 mt-1">
              Saldo bersih seluruh organisasi setelah diperhitungkan mutasi antar dompet.
            </p>
          </div>

          <div className="bg-white/5 border border-white/10 rounded-xl p-3 text-xs space-y-1">
            <div className="flex justify-between text-slate-300">
              <span>Porsi QRIS:</span>
              <span className="font-semibold text-white">
                {summary.totalBalance > 0
                  ? `${Math.round((summary.qris.balance / summary.totalBalance) * 100)}%`
                  : "0%"}
              </span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Porsi Tunai:</span>
              <span className="font-semibold text-white">
                {summary.totalBalance > 0
                  ? `${Math.round((summary.cash.balance / summary.totalBalance) * 100)}%`
                  : "0%"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Riwayat Mutasi Transfer Antar Dompet */}
      <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-border flex items-center justify-between">
          <div>
            <h2 className="font-heading font-bold text-foreground">Riwayat Mutasi Antar Dompet</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Catatan perpindahan saldo antara rekening QRIS dan kas tunai fisik
            </p>
          </div>
          <span className="text-xs font-medium text-muted-foreground bg-muted/60 px-3 py-1 rounded-lg">
            {summary.transfers.length} transaksi
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground font-semibold uppercase tracking-wider">
                <th className="text-left px-6 py-3">Tanggal</th>
                <th className="text-left px-6 py-3">Arah Transfer</th>
                <th className="text-right px-6 py-3">Nominal</th>
                <th className="text-left px-6 py-3">Keterangan</th>
                <th className="text-left px-6 py-3 hidden md:table-cell">Diproses Oleh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {summary.transfers.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground">
                    Belum ada riwayat transfer antar dompet.
                  </td>
                </tr>
              )}
              {summary.transfers.map((t) => {
                const isQrisToCash = t.fromWallet === "qris" && t.toWallet === "cash"
                return (
                  <tr key={t.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-6 py-3.5 text-xs text-muted-foreground whitespace-nowrap">
                      {format(new Date(t.date), "d MMM yyyy", { locale: localeId })}
                    </td>
                    <td className="px-6 py-3.5">
                      {isQrisToCash ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                          <span>QRIS</span>
                          <svg className="w-3.5 h-3.5 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                          </svg>
                          <span>Tunai (Tarik)</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200">
                          <span>Tunai</span>
                          <svg className="w-3.5 h-3.5 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                          </svg>
                          <span>QRIS (Setor)</span>
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-3.5 text-right font-heading font-bold text-foreground">
                      {formatRupiah(t.amount)}
                    </td>
                    <td className="px-6 py-3.5 text-xs text-muted-foreground">
                      {t.notes || "—"}
                    </td>
                    <td className="px-6 py-3.5 text-xs text-muted-foreground hidden md:table-cell">
                      {t.transferredBy}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Transfer */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-card rounded-2xl border border-border shadow-2xl w-full max-w-md p-6 space-y-5 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between">
              <h2 className="font-heading font-bold text-lg text-foreground">Transfer Antar Dompet</h2>
              <button
                onClick={() => setModalOpen(false)}
                className="text-muted-foreground hover:text-foreground p-1 rounded-lg transition-colors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleTransferSubmit} className="space-y-4">
              {/* Direction selector */}
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-2">
                  Arah Perpindahan Saldo
                </label>
                <div className="grid grid-cols-2 gap-3 relative items-center">
                  <div
                    onClick={() => { setFromWallet("qris"); setToWallet("cash") }}
                    className={`cursor-pointer rounded-xl border p-3 text-center transition-all ${
                      fromWallet === "qris"
                        ? "border-primary bg-primary/5 text-foreground ring-2 ring-primary/20"
                        : "border-border hover:bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    <p className="text-xs font-medium">Dari QRIS ke Tunai</p>
                    <p className="text-xs font-bold text-primary mt-0.5">(Tarik Tunai)</p>
                  </div>

                  <div
                    onClick={() => { setFromWallet("cash"); setToWallet("qris") }}
                    className={`cursor-pointer rounded-xl border p-3 text-center transition-all ${
                      fromWallet === "cash"
                        ? "border-primary bg-primary/5 text-foreground ring-2 ring-primary/20"
                        : "border-border hover:bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    <p className="text-xs font-medium">Dari Tunai ke QRIS</p>
                    <p className="text-xs font-bold text-primary mt-0.5">(Setor Tunai)</p>
                  </div>
                </div>
              </div>

              {/* Saldo info */}
              <div className="bg-muted/50 rounded-xl p-3 flex justify-between items-center text-xs">
                <span className="text-muted-foreground">
                  Saldo sumber ({fromWallet === "qris" ? "QRIS" : "Kas Tunai"}):
                </span>
                <span className="font-bold text-foreground">
                  {formatRupiah(availableSourceBalance)}
                </span>
              </div>

              {/* Nominal */}
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
                  Nominal Transfer (Rp)
                </label>
                <input
                  type="number"
                  required
                  min={1000}
                  max={availableSourceBalance}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Contoh: 100000"
                  className="w-full bg-background border border-border rounded-xl px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                />
              </div>

              {/* Tanggal */}
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
                  Tanggal Mutasi
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full bg-background border border-border rounded-xl px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                />
              </div>

              {/* Catatan */}
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
                  Catatan / Keterangan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Misal: Tarik dana DOKU untuk beli perlengkapan rapat..."
                  className="w-full bg-background border border-border rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                />
              </div>

              {/* Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-border text-sm font-medium hover:bg-muted/50 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending || Number(amount) <= 0 || Number(amount) > availableSourceBalance}
                  className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                >
                  {isPending ? "Memproses..." : "Konfirmasi Transfer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
