"use client"

import { useState, useTransition, useEffect, useMemo } from "react"
import { createWalletTransfer } from "@/app/actions/admin"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { id as localeId } from "date-fns/locale"
import type { WalletTransfer } from "@/lib/db/schema"

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n)
}

export interface LedgerItem {
  id: string
  date: Date | string
  wallet: "cash" | "qris"
  category: string
  title: string
  description?: string | null
  type: "IN" | "OUT"
  amount: number
  sourceType: "invoice" | "other_income" | "expense" | "transfer"
  person?: string | null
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
  ledger?: LedgerItem[]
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
  
  // Ledger view states
  const [activeTab, setActiveTab] = useState<"all" | "cash" | "qris" | "transfers">("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("all")

  const router = useRouter()

  useEffect(() => {
    setSummary(initialSummary)
  }, [initialSummary])

  function showToast(message: string, type: "success" | "error" = "success") {
    setToast({ message, type })
    setTimeout(() => setToast(null), 4000)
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

  const allLedger = summary.ledger || []

  // Filtered transactions
  const filteredLedger = useMemo(() => {
    return allLedger.filter((item) => {
      // Tab filter
      if (activeTab === "cash" && item.wallet !== "cash") return false
      if (activeTab === "qris" && item.wallet !== "qris") return false
      if (activeTab === "transfers" && item.sourceType !== "transfer") return false

      // Category filter
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const matchTitle = item.title.toLowerCase().includes(q)
        const matchDesc = (item.description || "").toLowerCase().includes(q)
        const matchPerson = (item.person || "").toLowerCase().includes(q)
        const matchCategory = item.category.toLowerCase().includes(q)
        if (!matchTitle && !matchDesc && !matchPerson && !matchCategory) return false
      }

      return true
    })
  }, [allLedger, activeTab, categoryFilter, searchQuery])

  // Categories list for filter dropdown
  const availableCategories = useMemo(() => {
    const set = new Set<string>()
    allLedger.forEach((item) => set.add(item.category))
    return Array.from(set)
  }, [allLedger])

  // Download Excel (.CSV format with UTF-8 BOM)
  function handleDownloadExcel() {
    const itemsToExport = filteredLedger

    let csvContent = "\uFEFF" // UTF-8 BOM so Excel opens it with proper encoding

    // Metadata header
    const tabName =
      activeTab === "cash"
        ? "DOMPET KAS TUNAI"
        : activeTab === "qris"
        ? "DOMPET QRIS DIGITAL"
        : activeTab === "transfers"
        ? "MUTASI TRANSFER"
        : "SEMUA DOMPET (GABUNGAN)"

    csvContent += `LAPORAN BUKU KAS & MUTASI DOMPET - ${tabName}\n`
    csvContent += `Tanggal Cetak: "${format(new Date(), "d MMMM yyyy, HH:mm", { locale: localeId })} WIB"\n`
    csvContent += `Saldo QRIS: "${formatRupiah(summary.qris.balance)}"\n`
    csvContent += `Saldo Kas Tunai: "${formatRupiah(summary.cash.balance)}"\n`
    csvContent += `Total Kas Bersih: "${formatRupiah(summary.totalBalance)}"\n\n`

    // Table Header
    csvContent += "No,Tanggal,Waktu,Dompet,Kategori,Keterangan / Transaksi,Pihak / Siswa / PIC,Tipe Arus,Uang Masuk (Debet),Uang Keluar (Kredit)\n"

    // Table Rows
    itemsToExport.forEach((item, index) => {
      const d = new Date(item.date)
      const tglStr = format(d, "yyyy-MM-dd")
      const jamStr = format(d, "HH:mm")
      const dompetStr = item.wallet === "qris" ? "QRIS / Bank" : "Kas Tunai"
      const kategoriStr = `"${(item.category || "").replace(/"/g, '""')}"`
      const titleStr = `"${(item.title || "").replace(/"/g, '""')}"`
      const personStr = `"${(item.person || "-").replace(/"/g, '""')}"`
      const tipeStr = item.type === "IN" ? "Masuk" : "Keluar"
      const masukVal = item.type === "IN" ? item.amount : 0
      const keluarVal = item.type === "OUT" ? item.amount : 0

      csvContent += `${index + 1},${tglStr},${jamStr},${dompetStr},${kategoriStr},${titleStr},${personStr},${tipeStr},${masukVal},${keluarVal}\n`
    })

    // Total Row
    const totalIn = itemsToExport.filter(i => i.type === "IN").reduce((s, i) => s + i.amount, 0)
    const totalOut = itemsToExport.filter(i => i.type === "OUT").reduce((s, i) => s + i.amount, 0)
    csvContent += `\n,,,TOTAL,,,,,${totalIn},${totalOut}\n`

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.setAttribute("download", `Buku_Kas_${activeTab}_${format(new Date(), "yyyyMMdd_HHmm")}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)

    showToast("✓ File Excel (.CSV) berhasil diunduh!")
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
          <h1 className="font-heading text-2xl font-bold text-foreground">Buku Kas & Dompet</h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            Pemisahan saldo QRIS vs Kas Tunai, mutasi transfer, dan pembukuan detail
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Download Excel Button */}
          <button
            onClick={handleDownloadExcel}
            className="inline-flex items-center justify-center gap-2 bg-emerald-600 text-white font-semibold px-4 py-2.5 rounded-xl hover:bg-emerald-700 transition-all shadow-xs text-sm"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Download Excel (.CSV)
          </button>

          {/* Transfer Button */}
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 bg-primary text-primary-foreground font-semibold px-4 py-2.5 rounded-xl hover:bg-primary/90 transition-all shadow-xs text-sm"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
            </svg>
            Transfer Antar Dompet
          </button>
        </div>
      </div>

      {/* Balance Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Dompet QRIS */}
        <div
          onClick={() => setActiveTab("qris")}
          className={`cursor-pointer bg-card rounded-2xl border p-5 shadow-xs space-y-4 transition-all ${
            activeTab === "qris" ? "border-blue-500 ring-2 ring-blue-500/20 shadow-md" : "border-border hover:border-border/80"
          }`}
        >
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
              <span>Pemasukan Iuran:</span>
              <span className="font-semibold text-foreground">+{formatRupiah(summary.qris.invoiceIncome)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Pemasukan Lain:</span>
              <span className="font-semibold text-foreground">+{formatRupiah(summary.qris.otherIncome)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Pengeluaran QRIS:</span>
              <span className="font-semibold text-foreground">-{formatRupiah(summary.qris.expenses)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Net Mutasi Transfer:</span>
              <span className={`font-semibold ${summary.qris.transfersIn - summary.qris.transfersOut >= 0 ? "text-emerald-600" : "text-amber-600"}`}>
                {summary.qris.transfersIn - summary.qris.transfersOut >= 0 ? "+" : ""}
                {formatRupiah(summary.qris.transfersIn - summary.qris.transfersOut)}
              </span>
            </div>
          </div>
        </div>

        {/* Dompet Tunai */}
        <div
          onClick={() => setActiveTab("cash")}
          className={`cursor-pointer bg-card rounded-2xl border p-5 shadow-xs space-y-4 transition-all ${
            activeTab === "cash" ? "border-emerald-500 ring-2 ring-emerald-500/20 shadow-md" : "border-border hover:border-border/80"
          }`}
        >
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
              <span>Pemasukan Iuran:</span>
              <span className="font-semibold text-foreground">+{formatRupiah(summary.cash.invoiceIncome)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Pemasukan Lain:</span>
              <span className="font-semibold text-foreground">+{formatRupiah(summary.cash.otherIncome)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Pengeluaran Kas:</span>
              <span className="font-semibold text-foreground">-{formatRupiah(summary.cash.expenses)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Net Mutasi Transfer:</span>
              <span className={`font-semibold ${summary.cash.transfersIn - summary.cash.transfersOut >= 0 ? "text-emerald-600" : "text-amber-600"}`}>
                {summary.cash.transfersIn - summary.cash.transfersOut >= 0 ? "+" : ""}
                {formatRupiah(summary.cash.transfersIn - summary.cash.transfersOut)}
              </span>
            </div>
          </div>
        </div>

        {/* Total Kas Bersih */}
        <div
          onClick={() => setActiveTab("all")}
          className={`cursor-pointer bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 text-white rounded-2xl p-5 shadow-xs space-y-4 flex flex-col justify-between transition-all ${
            activeTab === "all" ? "ring-2 ring-indigo-400/50 shadow-md" : ""
          }`}
        >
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
                  ? `${Math.round((summary.qris.balance / summary.totalBalance) * 100)}% (${formatRupiah(summary.qris.balance)})`
                  : "0%"}
              </span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Porsi Tunai:</span>
              <span className="font-semibold text-white">
                {summary.totalBalance > 0
                  ? `${Math.round((summary.cash.balance / summary.totalBalance) * 100)}% (${formatRupiah(summary.cash.balance)})`
                  : "0%"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs & Controls */}
      <div className="bg-card rounded-2xl border border-border p-4 shadow-xs space-y-4">
        {/* Tabs Row */}
        <div className="flex items-center justify-between flex-wrap gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              onClick={() => setActiveTab("all")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                activeTab === "all"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              }`}
            >
              Semua Transaksi ({allLedger.length})
            </button>
            <button
              onClick={() => setActiveTab("cash")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                activeTab === "cash"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              }`}
            >
              💵 Dompet Kas Tunai ({allLedger.filter(i => i.wallet === "cash").length})
            </button>
            <button
              onClick={() => setActiveTab("qris")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                activeTab === "qris"
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              }`}
            >
              💳 Dompet QRIS / Bank ({allLedger.filter(i => i.wallet === "qris").length})
            </button>
            <button
              onClick={() => setActiveTab("transfers")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                activeTab === "transfers"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              }`}
            >
              🔄 Riwayat Mutasi Antar Dompet ({summary.transfers.length})
            </button>
          </div>

          <div className="text-xs text-muted-foreground font-medium">
            Menampilkan: <strong className="text-foreground">{filteredLedger.length}</strong> transaksi
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <svg
              className="w-4 h-4 text-muted-foreground absolute left-3.5 top-3"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari transaksi, nama siswa, keterangan..."
              className="w-full pl-9 pr-4 py-2 bg-background border border-border rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full sm:w-48 py-2 px-3 bg-background border border-border rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all shrink-0"
          >
            <option value="all">Semua Kategori</option>
            {availableCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Detailed Ledger Table */}
      <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground font-semibold uppercase tracking-wider">
                <th className="text-left px-5 py-3">Tanggal</th>
                <th className="text-left px-5 py-3">Dompet</th>
                <th className="text-left px-5 py-3">Kategori</th>
                <th className="text-left px-5 py-3">Rincian Transaksi & Siswa</th>
                <th className="text-right px-5 py-3">Uang Masuk</th>
                <th className="text-right px-5 py-3">Uang Keluar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredLedger.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-muted-foreground text-sm">
                    Tidak ada transaksi yang cocok dengan filter yang dipilih.
                  </td>
                </tr>
              )}
              {filteredLedger.map((item) => {
                const isIncome = item.type === "IN"
                const isQris = item.wallet === "qris"

                return (
                  <tr key={item.id} className="hover:bg-muted/20 transition-colors">
                    {/* Tanggal */}
                    <td className="px-5 py-3.5 text-xs text-muted-foreground whitespace-nowrap">
                      {format(new Date(item.date), "d MMM yyyy, HH:mm", { locale: localeId })}
                    </td>

                    {/* Dompet */}
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border ${
                          isQris
                            ? "bg-blue-50 text-blue-700 border-blue-200"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200"
                        }`}
                      >
                        {isQris ? "💳 QRIS / Bank" : "💵 Kas Tunai"}
                      </span>
                    </td>

                    {/* Kategori */}
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className="text-xs font-medium bg-muted/60 text-foreground px-2 py-0.5 rounded-md border border-border">
                        {item.category}
                      </span>
                    </td>

                    {/* Rincian Transaksi */}
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-foreground text-xs">{item.title}</p>
                      {item.description && (
                        <p className="text-[11px] text-muted-foreground mt-0.5">{item.description}</p>
                      )}
                    </td>

                    {/* Uang Masuk (Debet) */}
                    <td className="px-5 py-3.5 text-right font-heading font-bold text-xs whitespace-nowrap text-emerald-600">
                      {isIncome ? `+${formatRupiah(item.amount)}` : "—"}
                    </td>

                    {/* Uang Keluar (Kredit) */}
                    <td className="px-5 py-3.5 text-right font-heading font-bold text-xs whitespace-nowrap text-red-600">
                      {!isIncome ? `-${formatRupiah(item.amount)}` : "—"}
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
