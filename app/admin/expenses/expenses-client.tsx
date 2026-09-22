"use client"

import { useState, useTransition, useEffect } from "react"
import { addExpense, deleteExpense } from "@/app/actions/admin"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { id as localeId } from "date-fns/locale"
import type { Expense } from "@/lib/db/schema"

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n)
}

const CATEGORIES = ["Konsumsi", "Acara", "Operasional", "Perlengkapan", "Lain-lain"]

export default function ExpensesClient({ initialExpenses }: { initialExpenses: Expense[] }) {
  const [expenses, setExpenses] = useState<Expense[]>(initialExpenses)
  const [modalOpen, setModalOpen] = useState(false)
  const [title, setTitle] = useState("")
  const [category, setCategory] = useState("Konsumsi")
  const [amount, setAmount] = useState("")
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0])
  const [wallet, setWallet] = useState<"cash" | "qris">("cash")
  const [description, setDescription] = useState("")
  const [isPending, startTransition] = useTransition()
  const [toast, setToast] = useState<string | null>(null)
  const router = useRouter()

  useEffect(() => {
    setExpenses(initialExpenses)
  }, [initialExpenses])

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

    // Optimistic instant add!
    const tempExp: Expense = {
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
    setExpenses(prev => [tempExp, ...prev])
    setModalOpen(false)
    setTitle("")
    setAmount("")
    setDescription("")
    setWallet("cash")
    showToast("⚡ Pengeluaran berhasil dicatat!")

    startTransition(async () => {
      try {
        await addExpense({
          title: tempExp.title,
          category: tempExp.category,
          amount: tempExp.amount,
          date,
          wallet,
          description: tempExp.description || undefined,
        })
        router.refresh()
      } catch (err: any) {
        showToast("Error: " + err.message)
        setExpenses(initialExpenses)
      }
    })
  }

  async function handleDelete(id: string, expTitle: string) {
    if (!confirm(`Hapus catatan pengeluaran "${expTitle}"?`)) return
    // Optimistic instant delete!
    setExpenses(prev => prev.filter(e => e.id !== id))
    showToast("⚡ Pengeluaran berhasil dihapus!")

    startTransition(async () => {
      try {
        await deleteExpense(id)
        router.refresh()
      } catch (err: any) {
        showToast("Error: " + err.message)
        setExpenses(initialExpenses)
      }
    })
  }

  const totalExpense = expenses.reduce((sum, item) => sum + item.amount, 0)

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
          <h1 className="font-heading text-2xl font-bold text-foreground">Pengeluaran Kas</h1>
          <p className="text-muted-foreground text-sm mt-1">Catat dan kelola riwayat pembiayaan dan operasional arisan / kas</p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="flex items-center gap-2 bg-primary text-primary-foreground font-semibold px-4 py-2.5 rounded-xl hover:bg-primary/90 transition-colors shadow-sm text-sm"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Catat Pengeluaran
        </button>
      </div>

      {/* Total Card */}
      <div className="bg-gradient-to-r from-amber-500/10 via-rose-500/10 to-transparent border border-amber-500/20 rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-semibold text-amber-600 uppercase tracking-wider">Total Pengeluaran Tercatat</span>
          <p className="font-heading text-3xl font-extrabold text-foreground mt-1">{formatRupiah(totalExpense)}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Dari {initialExpenses.length} transaksi pengeluaran</p>
        </div>
        <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-600 flex items-center justify-center shrink-0">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
      </div>

      {/* Modal Tambah Pengeluaran */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-card rounded-2xl border border-border shadow-2xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-4 mb-5">
              <h2 className="font-heading font-bold text-lg text-foreground">Tambah Pengeluaran Baru</h2>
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
                  Judul / Keperluan
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Cth: Pembelian konsumsi rapat mingguan"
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
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground uppercase tracking-wide mb-1.5">
                    Tanggal Pengeluaran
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
                  Nominal Pengeluaran (IDR)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-2.5 text-muted-foreground font-semibold text-sm">Rp</span>
                  <input
                    type="number"
                    required
                    min="1"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="50000"
                    className="w-full pl-10 border border-input rounded-xl px-3.5 py-2.5 text-sm font-bold bg-background focus:outline-none focus:ring-2 focus:ring-ring transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground uppercase tracking-wide mb-1.5">
                  Sumber Dompet Kas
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
                  placeholder="Cth: Diberikan kepada Ibu Bendahara, nota tersimpan di binder"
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
                  className="px-5 py-2.5 bg-primary text-primary-foreground rounded-xl text-sm font-semibold hover:bg-primary/90 disabled:opacity-60 transition-colors shadow-sm"
                >
                  {isPending ? "Menyimpan..." : "Simpan Pengeluaran"}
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
                <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Keperluan / Judul</th>
                <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Kategori</th>
                <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Dompet</th>
                <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nominal</th>
                <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Dicatat Oleh</th>
                <th className="text-right px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {expenses.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground text-sm">
                    Belum ada riwayat pengeluaran kas yang tercatat.
                  </td>
                </tr>
              )}
              {expenses.map((exp) => (
                <tr key={exp.id} className="hover:bg-muted/30 transition-colors group">
                  <td className="px-6 py-4 text-muted-foreground whitespace-nowrap">
                    {format(new Date(exp.date), "dd MMM yyyy", { locale: localeId })}
                  </td>
                  <td className="px-6 py-4">
                    <p className="font-semibold text-foreground">{exp.title}</p>
                    {exp.description && <p className="text-xs text-muted-foreground mt-0.5">{exp.description}</p>}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
                      {exp.category}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border ${
                        (exp.wallet || "cash") === "qris"
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200"
                      }`}
                    >
                      {(exp.wallet || "cash") === "qris" ? "QRIS" : "Tunai"}
                    </span>
                  </td>
                  <td className="px-6 py-4 font-bold text-amber-600 whitespace-nowrap">
                    {formatRupiah(exp.amount)}
                  </td>
                  <td className="px-6 py-4 text-xs text-muted-foreground whitespace-nowrap">
                    {exp.createdBy}
                  </td>
                  <td className="px-6 py-4 text-right whitespace-nowrap">
                    <button
                      onClick={() => handleDelete(exp.id, exp.title)}
                      disabled={isPending}
                      className="text-xs text-destructive hover:text-destructive/80 font-semibold p-1.5 rounded-lg hover:bg-destructive/10 transition-colors opacity-80 group-hover:opacity-100"
                      title="Hapus Pengeluaran"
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
