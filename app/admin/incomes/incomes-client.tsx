"use client"

import { useState, useTransition, useEffect } from "react"
import { addOtherIncome, deleteOtherIncome } from "@/app/actions/admin"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { id as localeId } from "date-fns/locale"
import type { OtherIncome } from "@/lib/db/schema"

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n)
}

const CATEGORIES = ["Donasi", "Sponsorship", "Bunga Bank", "Kas Awal / Saldo Awal", "Lain-lain"]

export default function IncomesClient({ initialIncomes }: { initialIncomes: OtherIncome[] }) {
  const [incomes, setIncomes] = useState<OtherIncome[]>(initialIncomes)
  const [modalOpen, setModalOpen] = useState(false)
  const [title, setTitle] = useState("")
  const [category, setCategory] = useState("Donasi")
  const [amount, setAmount] = useState("")
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0])
  const [wallet, setWallet] = useState<"cash" | "qris">("cash")
  const [description, setDescription] = useState("")
  const [isPending, startTransition] = useTransition()
  const [toast, setToast] = useState<string | null>(null)
  const router = useRouter()

  useEffect(() => {
    setIncomes(initialIncomes)
  }, [initialIncomes])

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 3500)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || !amount || Number(amount) <= 0 || !date) {
      showToast("Harap isi semua kolom dengan benar")
      return
    }

    // Optimistic instant add
    const tempInc: OtherIncome = {
      id: "temp-" + Date.now(),
      title,
      category,
      amount: Number(amount),
      date: new Date(date) as any,
      wallet,
      description: description || null,
      createdBy: "Admin",
      createdAt: new Date() as any,
      updatedAt: new Date() as any,
    }
    setIncomes(prev => [tempInc, ...prev])
    setModalOpen(false)
    setTitle("")
    setAmount("")
    setDescription("")
    setWallet("cash")
    showToast("⚡ Pemasukan berhasil dicatat!")

    startTransition(async () => {
      try {
        await addOtherIncome({
          title: tempInc.title,
          category: tempInc.category,
          amount: tempInc.amount,
          date,
          wallet,
          description: tempInc.description || undefined,
        })
        router.refresh()
      } catch (err: any) {
        showToast("Error: " + err.message)
        setIncomes(initialIncomes)
      }
    })
  }

  async function handleDelete(id: string, incTitle: string) {
    if (!confirm(`Hapus catatan pemasukan "${incTitle}"?`)) return
    // Optimistic instant delete
    setIncomes(prev => prev.filter(i => i.id !== id))
    showToast("⚡ Pemasukan berhasil dihapus!")

    startTransition(async () => {
      try {
        await deleteOtherIncome(id)
        router.refresh()
      } catch (err: any) {
        showToast("Error: " + err.message)
        setIncomes(initialIncomes)
      }
    })
  }

  const totalIncome = incomes.reduce((sum, item) => sum + item.amount, 0)

  return (
    <div className="space-y-6">
      {/* Toast */}
      {toast && (
        <div className="fixed top-4 right-4 z-50 bg-foreground text-background px-4 py-3 rounded-xl shadow-lg text-sm font-medium animate-in fade-in slide-in-from-top-2 duration-200">
          {toast}
        </div>
      )}

      {/* Header & Add Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">Pemasukan Lainnya</h1>
          <p className="text-muted-foreground text-sm mt-1">Catat dana masuk di luar tagihan bulanan anggota (donasi, sponsorship, kas awal, dll)</p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="flex items-center gap-2 bg-emerald-600 text-white font-semibold px-4 py-2.5 rounded-xl hover:bg-emerald-700 transition-colors shadow-sm text-sm"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Catat Pemasukan
        </button>
      </div>

      {/* Total Card */}
      <div className="bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-transparent border border-emerald-500/20 rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-semibold text-emerald-600 uppercase tracking-wider">Total Pemasukan Lainnya</span>
          <p className="font-heading text-3xl font-extrabold text-foreground mt-1">{formatRupiah(totalIncome)}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Dari {incomes.length} transaksi pemasukan tambahan</p>
        </div>
        <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-600 flex items-center justify-center shrink-0">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
          </svg>
        </div>
      </div>

      {/* Modal Tambah Pemasukan */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-card rounded-2xl border border-border shadow-2xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-4 mb-5">
              <h2 className="font-heading font-bold text-lg text-foreground">Tambah Pemasukan Baru</h2>
              <button
                onClick={() => setModalOpen(false)}
                className="text-muted-foreground hover:text-foreground p-1 rounded-lg transition-colors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-foreground uppercase tracking-wide mb-1.5">
                  Judul / Sumber Dana
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Cth: Donasi dari Pembina Arisan / Saldo Awal Tahun"
                  className="w-full border border-input rounded-xl px-3.5 py-2.5 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring transition-all"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-foreground uppercase tracking-wide mb-1.5">
                    Kategori
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full border border-input rounded-xl px-3.5 py-2.5 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring transition-all font-medium"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground uppercase tracking-wide mb-1.5">
                    Tanggal Terima
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full border border-input rounded-xl px-3.5 py-2.5 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground uppercase tracking-wide mb-1.5">
                  Nominal Pemasukan (IDR)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-2.5 text-muted-foreground font-semibold text-sm">Rp</span>
                  <input
                    type="number"
                    required
                    min="1"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="500000"
                    className="w-full pl-10 border border-input rounded-xl px-3.5 py-2.5 text-sm font-bold bg-background focus:outline-none focus:ring-2 focus:ring-ring transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground uppercase tracking-wide mb-1.5">
                  Tujuan Dompet Kas
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setWallet("cash")}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-all ${
                      wallet === "cash"
                        ? "bg-emerald-50 border-emerald-300 text-emerald-800 ring-2 ring-emerald-200"
                        : "border-border text-muted-foreground hover:bg-muted/50"
                    }`}
                  >
                    💵 Kas Tunai (Cash)
                  </button>
                  <button
                    type="button"
                    onClick={() => setWallet("qris")}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-all ${
                      wallet === "qris"
                        ? "bg-blue-50 border-blue-300 text-blue-800 ring-2 ring-blue-200"
                        : "border-border text-muted-foreground hover:bg-muted/50"
                    }`}
                  >
                    💳 Rekening / QRIS
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground uppercase tracking-wide mb-1.5">
                  Keterangan / Catatan Tambahan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Cth: Ditransfer ke rekening kas oleh Bapak X"
                  className="w-full border border-input rounded-xl px-3.5 py-2.5 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring transition-all resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 border border-border rounded-xl text-sm font-semibold text-muted-foreground hover:bg-muted transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2.5 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors shadow-sm"
                >
                  {isPending ? "Menyimpan..." : "Simpan Pemasukan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Tanggal</th>
                <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Sumber / Judul</th>
                <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Kategori</th>
                <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Dompet</th>
                <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nominal</th>
                <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Dicatat Oleh</th>
                <th className="text-right px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {incomes.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground text-sm">
                    Belum ada riwayat pemasukan lainnya yang tercatat.
                  </td>
                </tr>
              )}
              {incomes.map((inc) => (
                <tr key={inc.id} className="hover:bg-muted/30 transition-colors group">
                  <td className="px-6 py-4 text-muted-foreground whitespace-nowrap">
                    {format(new Date(inc.date), "dd MMM yyyy", { locale: localeId })}
                  </td>
                  <td className="px-6 py-4">
                    <p className="font-semibold text-foreground">{inc.title}</p>
                    {inc.description && <p className="text-xs text-muted-foreground mt-0.5">{inc.description}</p>}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-700 border border-emerald-500/20">
                      {inc.category}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border ${
                        (inc.wallet || "cash") === "qris"
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200"
                      }`}
                    >
                      {(inc.wallet || "cash") === "qris" ? "QRIS" : "Tunai"}
                    </span>
                  </td>
                  <td className="px-6 py-4 font-bold text-emerald-600 whitespace-nowrap">
                    + {formatRupiah(inc.amount)}
                  </td>
                  <td className="px-6 py-4 text-xs text-muted-foreground whitespace-nowrap">
                    {inc.createdBy}
                  </td>
                  <td className="px-6 py-4 text-right whitespace-nowrap">
                    <button
                      onClick={() => handleDelete(inc.id, inc.title)}
                      disabled={isPending}
                      className="text-xs text-destructive hover:text-destructive/80 font-semibold p-1.5 rounded-lg hover:bg-destructive/10 transition-colors opacity-80 group-hover:opacity-100"
                      title="Hapus Pemasukan"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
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
