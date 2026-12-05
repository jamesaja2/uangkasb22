"use client"

import { useState, useTransition, useEffect, useMemo } from "react"
import { markAsPaidManual, applyPenalties, sendReminderEmails, createCustomInvoices } from "@/app/actions/admin"
import { useRouter } from "next/navigation"
import { StatusBadge } from "@/components/status-badge"
import type { Invoice, BillingPeriod, Member } from "@/lib/db/schema"
import { format } from "date-fns"
import { id as localeId } from "date-fns/locale"

const MONTHS_ID = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"]

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n)
}

type Row = { invoice: Invoice; period: BillingPeriod | null; member?: Member | null }

export default function InvoicesClient({
  initialInvoices,
  initialPeriods,
  members,
}: {
  initialInvoices: Row[]
  initialPeriods: BillingPeriod[]
  members: Member[]
}) {
  const [invoices, setInvoices] = useState<Row[]>(initialInvoices)
  const [filter, setFilter] = useState<"all" | "unpaid" | "overdue" | "paid">("all")
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [isPending, startTransition] = useTransition()
  const [toast, setToast] = useState<string | null>(null)

  // Manual payment modal state (Cash / QRIS + Waive Penalty)
  const [payModal, setPayModal] = useState<Row | null>(null)
  const [payMethod, setPayMethod] = useState<"cash" | "qris">("cash")
  const [waivePenalty, setWaivePenalty] = useState(false)
  const [payNote, setPayNote] = useState("")

  // Custom bill modal state
  const [customModalOpen, setCustomModalOpen] = useState(false)
  const [customTitle, setCustomTitle] = useState("")
  const [customAmount, setCustomAmount] = useState("")
  const [customDueDate, setCustomDueDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 7)
    return d.toISOString().split("T")[0]
  })
  const [customNotes, setCustomNotes] = useState("")
  const [selectedMemberEmails, setSelectedMemberEmails] = useState<string[]>([])
  const [memberSearch, setMemberSearch] = useState("")

  const router = useRouter()

  useEffect(() => {
    setInvoices(initialInvoices)
  }, [initialInvoices])

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 4000)
  }

  const activeMembers = useMemo(
    () => members.filter((m) => m.isActive).sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email)),
    [members]
  )

  const filteredModalMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase()
    if (!q) return activeMembers
    return activeMembers.filter(
      (m) => (m.name || "").toLowerCase().includes(q) || m.email.toLowerCase().includes(q)
    )
  }, [activeMembers, memberSearch])

  // Combine periods from DB + any period attached to invoices
  const availablePeriods = useMemo(() => {
    const map = new Map<string, BillingPeriod>()
    for (const p of initialPeriods) map.set(p.id, p)
    for (const r of invoices) {
      if (r.period) map.set(r.period.id, r.period)
    }
    return Array.from(map.values()).sort((a, b) => b.year - a.year || b.month - a.month)
  }, [initialPeriods, invoices])

  const hasCustomInvoices = useMemo(
    () => invoices.some((r) => r.invoice.isCustom || r.invoice.billingPeriodId === "custom"),
    [invoices]
  )

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return invoices.filter((r) => {
      const matchStatus =
        filter === "all"
          ? true
          : filter === "unpaid"
            ? r.invoice.status !== "paid"
            : r.invoice.status === filter
      const matchPeriod =
        selectedPeriodId === "all"
          ? true
          : selectedPeriodId === "custom"
            ? Boolean(r.invoice.isCustom || r.invoice.billingPeriodId === "custom")
            : r.invoice.billingPeriodId === selectedPeriodId
      const matchSearch =
        !q ||
        (r.member?.name || "").toLowerCase().includes(q) ||
        r.invoice.memberEmail.toLowerCase().includes(q) ||
        (r.invoice.title || "").toLowerCase().includes(q)
      return matchStatus && matchPeriod && matchSearch
    })
  }, [invoices, filter, selectedPeriodId, searchQuery])

  // Count distinct periods currently displayed
  const displayedPeriodCount = useMemo(() => {
    const ids = new Set(filtered.map((r) => r.invoice.billingPeriodId))
    return ids.size
  }, [filtered])

  function openPayModal(row: Row) {
    setPayModal(row)
    setPayMethod("cash")
    setWaivePenalty(false)
    setPayNote("")
  }

  async function handleMarkPaid() {
    if (!payModal) return
    const targetId = payModal.invoice.id
    const finalPenalty = waivePenalty ? 0 : payModal.invoice.penaltyAmount
    const finalTotal = payModal.invoice.baseAmount + finalPenalty
    const methodLabel = payMethod === "qris" ? "QRIS" : "Cash"

    // Optimistic instant update
    setInvoices((prev) =>
      prev.map((r) =>
        r.invoice.id === targetId
          ? {
              ...r,
              invoice: {
                ...r.invoice,
                status: "paid",
                paymentMethod: payMethod,
                penaltyAmount: finalPenalty,
                totalAmount: finalTotal,
              },
            }
          : r
      )
    )
    const noteToSend = payNote
    const methodToSend = payMethod
    const waiveToSend = waivePenalty
    setPayModal(null)
    setPayNote("")
    showToast(
      `⚡ Tagihan ditandai lunas (${methodLabel}${waiveToSend ? ", tanpa denda" : ""})!`
    )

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
        setInvoices(initialInvoices)
      }
    })
  }

  async function handleCreateCustomBill(e: React.FormEvent) {
    e.preventDefault()
    if (!customTitle.trim()) {
      showToast("❌ Judul tagihan khusus wajib diisi.")
      return
    }
    const amt = Number(customAmount)
    if (!amt || amt <= 0) {
      showToast("❌ Nominal tagihan harus lebih besar dari 0.")
      return
    }
    if (!customDueDate) {
      showToast("❌ Tanggal jatuh tempo wajib diisi.")
      return
    }
    if (selectedMemberEmails.length === 0) {
      showToast("❌ Pilih minimal 1 anggota.")
      return
    }

    startTransition(async () => {
      try {
        const res = await createCustomInvoices({
          title: customTitle.trim(),
          amount: amt,
          dueDate: customDueDate,
          memberEmails: selectedMemberEmails,
          notes: customNotes.trim() || undefined,
        })
        setCustomModalOpen(false)
        setCustomTitle("")
        setCustomAmount("")
        setCustomNotes("")
        setSelectedMemberEmails([])
        setMemberSearch("")
        showToast(`✔ Berhasil membuat ${res.created} tagihan khusus!`)
        router.refresh()
      } catch (err: any) {
        showToast("❌ " + (err.message || String(err)))
      }
    })
  }

  function toggleMemberEmail(email: string) {
    setSelectedMemberEmails((prev) =>
      prev.includes(email) ? prev.filter((e) => e !== email) : [...prev, email]
    )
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
    const periodObj = availablePeriods.find((p) => p.id === selectedPeriodId)
    const periodLabel =
      selectedPeriodId === "custom"
        ? "Tagihan Khusus"
        : periodObj
          ? `Periode ${MONTHS_ID[periodObj.month - 1]} ${periodObj.year}`
          : "Semua Periode"
    if (!confirm(`Kirim email reminder ke anggota yang belum bayar / terlambat pada [${periodLabel}]?`)) return
    showToast(`⏳ Mengirim email reminder (${periodLabel}) via SMTP...`)
    startTransition(async () => {
      try {
        const result = await sendReminderEmails({ billingPeriodId: selectedPeriodId })
        showToast(
          `✔ Berhasil mengirim ${result.sent} email reminder untuk ${periodLabel}!` +
            (result.error ? ` (Sebagian gagal: ${result.error})` : "")
        )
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

      {/* Manual Payment Confirm Modal (Cash / QRIS + Waive Penalty) */}
      {payModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="bg-card rounded-2xl border border-border shadow-xl w-full max-w-md p-6">
            <h2 className="font-heading font-bold text-lg text-foreground mb-1">Konfirmasi Pembayaran Lunas</h2>
            <p className="text-sm text-muted-foreground mb-4">
              Tandai tagihan <strong>{payModal.member?.name || payModal.invoice.memberEmail.split("@")[0]}</strong> sebagai lunas.
            </p>

            {/* Payment Method Selector */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-foreground mb-1.5">Metode Pembayaran</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPayMethod("cash")}
                  className={`py-2.5 px-3 rounded-xl text-sm font-semibold border transition-all flex items-center justify-center gap-2 ${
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
                  className={`py-2.5 px-3 rounded-xl text-sm font-semibold border transition-all flex items-center justify-center gap-2 ${
                    payMethod === "qris"
                      ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                      : "bg-background text-foreground border-border hover:bg-muted"
                  }`}
                >
                  📱 QRIS
                </button>
              </div>
            </div>

            {/* Summary */}
            <div className="bg-muted rounded-xl p-4 mb-4 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Nominal Pokok</span>
                <span className="font-semibold">{formatRupiah(payModal.invoice.baseAmount)}</span>
              </div>
              {payModal.invoice.penaltyAmount > 0 && (
                <div className="flex justify-between">
                  <span className={waivePenalty ? "text-muted-foreground line-through" : "text-red-500"}>Denda</span>
                  <span className={waivePenalty ? "text-emerald-600 font-semibold" : "font-semibold text-red-500"}>
                    {waivePenalty ? "Rp 0 (Dihapuskan)" : `+ ${formatRupiah(payModal.invoice.penaltyAmount)}`}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 mt-1">
                <span className="font-semibold">Total Diterima ({payMethod === "qris" ? "QRIS" : "Cash"})</span>
                <span className="font-bold text-foreground">
                  {formatRupiah(payModal.invoice.baseAmount + (waivePenalty ? 0 : payModal.invoice.penaltyAmount))}
                </span>
              </div>
            </div>

            {/* Waive Penalty Checkbox */}
            {payModal.invoice.penaltyAmount > 0 && (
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
                    Hapus denda {formatRupiah(payModal.invoice.penaltyAmount)} (misal anggota sudah bayar sebelum jatuh tempo tapi admin baru sempat centang).
                  </div>
                </div>
              </label>
            )}

            <div className="mb-5">
              <label className="block text-sm font-medium text-foreground mb-1.5">Catatan (opsional)</label>
              <input
                type="text"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder={payMethod === "qris" ? "Cth: Bukti transfer QRIS sudah dicek" : "Cth: Dibayar saat rapat"}
                className="w-full border border-input rounded-lg px-3 py-2.5 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setPayModal(null)
                  setPayNote("")
                }}
                className="flex-1 border border-border text-foreground font-semibold py-2.5 rounded-xl hover:bg-muted text-sm"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleMarkPaid}
                disabled={isPending}
                className={`flex-1 text-white font-semibold py-2.5 rounded-xl hover:opacity-90 disabled:opacity-60 text-sm ${
                  payMethod === "qris" ? "bg-blue-600" : "bg-emerald-600"
                }`}
              >
                {isPending ? "Menyimpan..." : `Konfirmasi Lunas (${payMethod === "qris" ? "QRIS" : "Cash"})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Special Bill Modal */}
      {customModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="bg-card rounded-2xl border border-border shadow-xl w-full max-w-lg max-h-[90vh] flex flex-col">
            <div className="p-6 border-b border-border">
              <h2 className="font-heading font-bold text-lg text-foreground">Tambah Tagihan Khusus</h2>
              <p className="text-sm text-muted-foreground mt-0.5">
                Buat tagihan di luar iuran bulanan dengan nominal, tanggal jatuh tempo, dan anggota pilihan.
              </p>
            </div>

            <form onSubmit={handleCreateCustomBill} className="p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">
                  Nama / Judul Tagihan <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="Cth: Iuran Makrab, Kaos Angkatan, Acara Akhir Tahun"
                  className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">
                    Nominal (Rp) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    required
                    min={1000}
                    step={500}
                    value={customAmount}
                    onChange={(e) => setCustomAmount(e.target.value)}
                    placeholder="Cth: 50000"
                    className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">
                    Tanggal Jatuh Tempo <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={customDueDate}
                    onChange={(e) => setCustomDueDate(e.target.value)}
                    className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Catatan (opsional)</label>
                <input
                  type="text"
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  placeholder="Keterangan tambahan untuk anggota"
                  className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>

              {/* Member Picker */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-sm font-medium text-foreground">
                    Pilih Anggota ({selectedMemberEmails.length}/{activeMembers.length}) <span className="text-red-500">*</span>
                  </label>
                  <div className="flex gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setSelectedMemberEmails(activeMembers.map((m) => m.email))}
                      className="text-primary font-semibold hover:underline"
                    >
                      Pilih Semua
                    </button>
                    <span className="text-muted-foreground">•</span>
                    <button
                      type="button"
                      onClick={() => setSelectedMemberEmails([])}
                      className="text-muted-foreground hover:text-foreground hover:underline"
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Cari nama atau email anggota..."
                  className="w-full border border-input rounded-lg px-3 py-1.5 text-xs bg-background mb-2 focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <div className="border border-border rounded-xl max-h-48 overflow-y-auto divide-y divide-border">
                  {filteredModalMembers.length === 0 ? (
                    <div className="p-4 text-center text-xs text-muted-foreground">Tidak ada anggota ditemukan.</div>
                  ) : (
                    filteredModalMembers.map((m) => {
                      const checked = selectedMemberEmails.includes(m.email)
                      return (
                        <label
                          key={m.id}
                          className={`flex items-center gap-3 px-3 py-2 cursor-pointer text-sm hover:bg-muted/40 ${
                            checked ? "bg-primary/5" : ""
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMemberEmail(m.email)}
                            className="h-4 w-4 rounded accent-primary"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-foreground truncate">{m.name || m.email.split("@")[0]}</div>
                            <div className="text-xs text-muted-foreground truncate">{m.email}</div>
                          </div>
                        </label>
                      )
                    })
                  )}
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCustomModalOpen(false)}
                  className="flex-1 border border-border text-foreground font-semibold py-2.5 rounded-xl hover:bg-muted text-sm"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex-1 bg-primary text-primary-foreground font-semibold py-2.5 rounded-xl hover:opacity-90 disabled:opacity-60 text-sm"
                >
                  {isPending ? "Membuat..." : `Buat Tagihan (${selectedMemberEmails.length} Orang)`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">Tagihan</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Menampilkan <strong>{filtered.length}</strong> tagihan
            {selectedPeriodId === "all" && displayedPeriodCount > 0 && ` dari ${displayedPeriodCount} periode`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setCustomModalOpen(true)}
            disabled={isPending}
            className="flex items-center gap-1.5 bg-primary text-primary-foreground font-semibold px-3.5 py-2 rounded-xl hover:opacity-90 transition-opacity text-sm disabled:opacity-60 shadow-sm"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Tagihan Khusus
          </button>
          <button
            onClick={handleApplyPenalties}
            disabled={isPending}
            className="flex items-center gap-1.5 border border-border bg-card text-foreground font-semibold px-3 py-2 rounded-xl hover:bg-muted transition-colors text-sm disabled:opacity-60"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            </svg>
            Terapkan Denda
          </button>
          <button
            onClick={handleSendReminders}
            disabled={isPending}
            className="flex items-center gap-1.5 border border-border bg-card text-foreground font-semibold px-3 py-2 rounded-xl hover:bg-muted transition-colors text-sm disabled:opacity-60"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
            Kirim Reminder ({selectedPeriodId === "all" ? "Semua Periode" : selectedPeriodId === "custom" ? "Tagihan Khusus" : "Periode Terpilih"})
          </button>
        </div>
      </div>

      {/* Filter tabs, Search & Period selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-muted/40 p-2.5 rounded-2xl border border-border">
        <div className="flex gap-1 p-1 bg-muted rounded-xl w-fit">
          {(["all", "unpaid", "overdue", "paid"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                filter === f ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {{ all: "Semua", unpaid: "Belum Bayar", overdue: "Terlambat", paid: "Lunas" }[f]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari anggota / judul..."
            className="border border-input rounded-xl px-3 py-1.5 text-sm bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-ring w-48"
          />
          <select
            value={selectedPeriodId}
            onChange={(e) => setSelectedPeriodId(e.target.value)}
            className="border border-input rounded-xl px-3 py-1.5 text-sm bg-card text-foreground font-bold focus:outline-none focus:ring-2 focus:ring-ring transition-all shadow-sm"
          >
            <option value="all">📅 Semua Periode ({invoices.length} tagihan)</option>
            {hasCustomInvoices && <option value="custom">✨ Tagihan Khusus</option>}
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
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Periode / Tagihan</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Iuran</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Denda</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Total</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Status</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">
                    Tidak ada tagihan.
                  </td>
                </tr>
              )}
              {filtered.map(({ invoice, period, member }) => {
                const isCustom = Boolean(invoice.isCustom || invoice.billingPeriodId === "custom")
                const effectiveDueDate = invoice.dueDate || period?.dueDate
                return (
                  <tr key={invoice.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-6 py-3 font-semibold text-foreground">
                      {member?.name || invoice.memberEmail.split("@")[0]}
                    </td>
                    <td className="px-6 py-3 text-muted-foreground">
                      {isCustom ? (
                        <div>
                          <span className="inline-flex items-center gap-1 font-semibold text-primary">
                            ✨ {invoice.title || "Tagihan Khusus"}
                          </span>
                          {effectiveDueDate && (
                            <div className="text-xs text-muted-foreground">
                              JT: {format(new Date(effectiveDueDate), "d MMM yyyy", { locale: localeId })}
                            </div>
                          )}
                        </div>
                      ) : period ? (
                        `${MONTHS_ID[(period.month ?? 1) - 1]} ${period.year}`
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="px-6 py-3">{formatRupiah(invoice.baseAmount)}</td>
                    <td className="px-6 py-3 text-red-500">
                      {invoice.penaltyAmount > 0 ? `+ ${formatRupiah(invoice.penaltyAmount)}` : "-"}
                    </td>
                    <td className="px-6 py-3 font-semibold">{formatRupiah(invoice.baseAmount + invoice.penaltyAmount)}</td>
                    <td className="px-6 py-3">
                      <StatusBadge status={invoice.status} />
                    </td>
                    <td className="px-6 py-3">
                      {invoice.status !== "paid" ? (
                        <button
                          onClick={() => openPayModal({ invoice, period, member })}
                          className="inline-flex items-center gap-1 text-xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 px-3 py-1.5 rounded-xl font-semibold hover:bg-emerald-500/20 transition-all shadow-sm"
                          title="Centang Lunas (Cash / QRIS)"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                          Centang Lunas
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground uppercase">
                          ✔ Lunas ({invoice.paymentMethod || "online"})
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
