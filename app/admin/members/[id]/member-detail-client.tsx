"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { id as localeId } from "date-fns/locale"
import { StatusBadge } from "@/components/status-badge"
import { markAsPaidManual } from "@/app/actions/admin"
import { getInvoiceTitle } from "@/lib/utils"
import type { Member, Invoice, BillingPeriod } from "@/lib/db/schema"

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n)
}

const MONTHS_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
]

interface MemberDetailData {
  member: Member
  invoices: {
    invoice: Invoice
    period: BillingPeriod | null
  }[]
  stats: {
    totalInvoices: number
    paidCount: number
    unpaidCount: number
    overdueCount: number
    totalPaidAmount: number
    totalUnpaidAmount: number
    totalPenalties: number
  }
}

export default function MemberDetailClient({ data }: { data: MemberDetailData }) {
  const router = useRouter()
  const [invoices, setInvoices] = useState(data.invoices)
  const [cashModalInvoice, setCashModalInvoice] = useState<Invoice | null>(null)
  const [payMethod, setPayMethod] = useState<"cash" | "qris">("cash")
  const [waivePenalty, setWaivePenalty] = useState(false)
  const [cashNote, setCashNote] = useState("")
  const [isPending, startTransition] = useTransition()
  const [toast, setToast] = useState<string | null>(null)

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 3500)
  }

  function openPayModal(inv: Invoice) {
    setCashModalInvoice(inv)
    setPayMethod("cash")
    setWaivePenalty(false)
    setCashNote("")
  }

  async function handleConfirmCashPay() {
    if (!cashModalInvoice) return
    const targetId = cashModalInvoice.id
    const finalPenalty = waivePenalty ? 0 : cashModalInvoice.penaltyAmount
    const methodToSend = payMethod
    const waiveToSend = waivePenalty
    const note = cashNote

    // Optimistic update
    setInvoices((prev) =>
      prev.map((r) =>
        r.invoice.id === targetId
          ? {
              ...r,
              invoice: {
                ...r.invoice,
                status: "paid",
                paymentMethod: methodToSend,
                penaltyAmount: finalPenalty,
                totalAmount: r.invoice.baseAmount + finalPenalty,
                paidAt: new Date() as any,
              },
            }
          : r
      )
    )

    setCashModalInvoice(null)
    setCashNote("")
    showToast(`Tagihan berhasil ditandai Lunas (${methodToSend === "qris" ? "QRIS" : "Cash"}${waiveToSend ? ", tanpa denda" : ""})!`)

    startTransition(async () => {
      try {
        await markAsPaidManual(targetId, {
          method: methodToSend,
          waivePenalty: waiveToSend,
          note,
        })
        router.refresh()
      } catch (e: any) {
        showToast(e.message || "Gagal mengubah status tagihan")
        router.refresh()
      }
    })
  }

  const { member, stats } = data

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg border bg-emerald-50 border-emerald-300 text-emerald-800 text-sm font-semibold animate-in fade-in slide-in-from-top-2">
          {toast}
        </div>
      )}

      {/* Back button */}
      <Link
        href="/admin/members"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
        Kembali ke Daftar Anggota
      </Link>

      {/* Member Profile Header Card */}
      <div className="bg-card rounded-2xl border border-border p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary font-heading font-black text-xl flex items-center justify-center border border-primary/20 shrink-0">
              {(member.name || member.email)[0].toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="font-heading text-xl font-bold text-foreground">
                  {member.name || "Nama Belum Diisi"}
                </h1>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                    member.isAdmin
                      ? "bg-primary/10 text-primary border-primary/20"
                      : "bg-muted text-muted-foreground border-border"
                  }`}
                >
                  {member.isAdmin ? "Admin" : "Anggota / Siswa"}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                    member.isActive
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-red-50 text-red-700 border-red-200"
                  }`}
                >
                  {member.isActive ? "Aktif" : "Nonaktif"}
                </span>
              </div>
              <p className="text-sm text-muted-foreground mt-0.5">{member.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              Terdaftar sejak:{" "}
              <strong className="text-foreground font-semibold">
                {member.createdAt ? format(new Date(member.createdAt), "d MMMM yyyy", { locale: localeId }) : "—"}
              </strong>
            </span>
          </div>
        </div>

        {/* Contact info row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 mt-6 pt-5 border-t border-border text-xs">
          <div>
            <span className="text-muted-foreground block mb-0.5">Nomor Telepon / WhatsApp:</span>
            <span className="font-semibold text-foreground">{member.phone || "—"}</span>
          </div>
          <div className="sm:col-span-2">
            <span className="text-muted-foreground block mb-0.5">Alamat / Keterangan:</span>
            <span className="font-semibold text-foreground">{member.address || "—"}</span>
          </div>
        </div>
      </div>

      {/* Invoice Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card rounded-2xl border border-border p-4 shadow-xs">
          <span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Total Tagihan</span>
          <p className="font-heading text-2xl font-bold text-foreground mt-1">{stats.totalInvoices} periode</p>
        </div>
        <div className="bg-card rounded-2xl border border-border p-4 shadow-xs">
          <span className="text-xs text-emerald-600 font-semibold uppercase tracking-wider">Sudah Dibayar</span>
          <p className="font-heading text-2xl font-bold text-emerald-600 mt-1">
            {formatRupiah(stats.totalPaidAmount)}
          </p>
          <span className="text-xs text-muted-foreground mt-0.5 block">{stats.paidCount} tagihan lunas</span>
        </div>
        <div className="bg-card rounded-2xl border border-border p-4 shadow-xs">
          <span className="text-xs text-red-600 font-semibold uppercase tracking-wider">Tunggakan</span>
          <p className="font-heading text-2xl font-bold text-red-600 mt-1">
            {formatRupiah(stats.totalUnpaidAmount)}
          </p>
          <span className="text-xs text-muted-foreground mt-0.5 block">
            {stats.unpaidCount + stats.overdueCount} tagihan belum lunas
          </span>
        </div>
        <div className="bg-card rounded-2xl border border-border p-4 shadow-xs">
          <span className="text-xs text-amber-600 font-semibold uppercase tracking-wider">Total Denda</span>
          <p className="font-heading text-2xl font-bold text-amber-600 mt-1">
            {formatRupiah(stats.totalPenalties)}
          </p>
          <span className="text-xs text-muted-foreground mt-0.5 block">Akumulasi keterlambatan</span>
        </div>
      </div>

      {/* Invoices List Table */}
      <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-xs">
        <div className="px-6 py-4 border-b border-border flex items-center justify-between">
          <div>
            <h2 className="font-heading font-bold text-foreground">Daftar Tagihan Siswa</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Seluruh riwayat tagihan iuran kas untuk {member.name || member.email}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground font-semibold uppercase tracking-wider">
                <th className="text-left px-6 py-3">Periode</th>
                <th className="text-right px-6 py-3">Iuran Pokok</th>
                <th className="text-right px-6 py-3">Denda</th>
                <th className="text-right px-6 py-3">Total</th>
                <th className="text-left px-6 py-3">Status</th>
                <th className="text-left px-6 py-3">Metode / Bayar</th>
                <th className="text-right px-6 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {invoices.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">
                    Belum ada tagihan yang dibuat untuk siswa ini.
                  </td>
                </tr>
              )}
              {invoices.map(({ invoice: inv, period }) => {
                const isPaid = inv.status === "paid"
                const isCustom = Boolean(inv.isCustom || inv.billingPeriodId === "custom")
                const periodLabel = getInvoiceTitle(inv, period)

                return (
                  <tr key={inv.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-6 py-3.5 font-medium text-foreground whitespace-nowrap">
                      {isCustom ? `✨ ${periodLabel}` : periodLabel}
                    </td>
                    <td className="px-6 py-3.5 text-right text-muted-foreground">
                      {formatRupiah(inv.baseAmount)}
                    </td>
                    <td className="px-6 py-3.5 text-right font-medium text-red-600">
                      {inv.penaltyAmount > 0 ? `+${formatRupiah(inv.penaltyAmount)}` : "—"}
                    </td>
                    <td className="px-6 py-3.5 text-right font-heading font-bold text-foreground">
                      {formatRupiah(inv.baseAmount + inv.penaltyAmount)}
                    </td>
                    <td className="px-6 py-3.5">
                      <StatusBadge status={inv.status as any} />
                    </td>
                    <td className="px-6 py-3.5 text-xs text-muted-foreground">
                      {isPaid ? (
                        <div>
                          <span className="font-semibold text-foreground uppercase">
                            {inv.paymentMethod === "qris" ? "QRIS" : "Tunai"}
                          </span>
                          {inv.paidAt && (
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              {format(new Date(inv.paidAt), "d MMM yyyy, HH:mm", { locale: localeId })}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground/70">Belum dibayar</span>
                      )}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      {!isPaid ? (
                        <button
                          onClick={() => openPayModal(inv)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold transition-colors shadow-xs"
                        >
                          Centang Lunas
                        </button>
                      ) : (
                        <span className="text-xs text-emerald-700 font-semibold">✓ Lunas</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manual Payment Modal Confirmation */}
      {cashModalInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-card rounded-2xl border border-border shadow-2xl w-full max-w-md p-6 space-y-4 animate-in fade-in zoom-in-95">
            <h2 className="font-heading font-bold text-lg text-foreground">
              Konfirmasi Pelunasan Manual
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPayMethod("cash")}
                className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all ${
                  payMethod === "cash"
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-background text-foreground border-border hover:bg-muted"
                }`}
              >
                💵 Cash (Tunai)
              </button>
              <button
                type="button"
                onClick={() => setPayMethod("qris")}
                className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all ${
                  payMethod === "qris"
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-background text-foreground border-border hover:bg-muted"
                }`}
              >
                📱 QRIS
              </button>
            </div>

            <div className="bg-muted/50 rounded-xl p-3.5 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Nominal Pokok:</span>
                <span className="font-semibold text-foreground">{formatRupiah(cashModalInvoice.baseAmount)}</span>
              </div>
              {cashModalInvoice.penaltyAmount > 0 && (
                <div className="flex justify-between">
                  <span className={waivePenalty ? "text-muted-foreground line-through" : "text-red-500"}>Denda:</span>
                  <span className={waivePenalty ? "font-semibold text-emerald-600" : "font-semibold text-red-500"}>
                    {waivePenalty ? "Rp 0 (Dihapuskan)" : `+ ${formatRupiah(cashModalInvoice.penaltyAmount)}`}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-1.5 mt-1">
                <span className="text-muted-foreground font-semibold">Total Diterima:</span>
                <span className="font-bold text-foreground">
                  {formatRupiah(cashModalInvoice.baseAmount + (waivePenalty ? 0 : cashModalInvoice.penaltyAmount))}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Dompet Penerima:</span>
                <span className="font-semibold text-emerald-600">
                  {payMethod === "qris" ? "Dompet QRIS" : "Dompet Kas Tunai (Cash)"}
                </span>
              </div>
            </div>

            {cashModalInvoice.penaltyAmount > 0 && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={waivePenalty}
                  onChange={(e) => setWaivePenalty(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-amber-600"
                />
                <div>
                  <div className="font-semibold text-foreground">Centang Lunas Tanpa Denda</div>
                  <div className="text-muted-foreground">Hapus denda {formatRupiah(cashModalInvoice.penaltyAmount)}</div>
                </div>
              </label>
            )}

            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1.5">
                Catatan Pembayaran (Opsional)
              </label>
              <input
                type="text"
                value={cashNote}
                onChange={(e) => setCashNote(e.target.value)}
                placeholder="Contoh: Diterima langsung di meja bendahara..."
                className="w-full bg-background border border-border rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setCashModalInvoice(null)}
                className="px-4 py-2.5 rounded-xl border border-border text-sm font-medium hover:bg-muted/50 transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmCashPay}
                disabled={isPending}
                className={`px-5 py-2.5 rounded-xl text-white text-sm font-semibold transition-all shadow-xs disabled:opacity-50 ${
                  payMethod === "qris" ? "bg-blue-600 hover:bg-blue-700" : "bg-emerald-600 hover:bg-emerald-700"
                }`}
              >
                {isPending ? "Memproses..." : `Konfirmasi Lunas (${payMethod === "qris" ? "QRIS" : "Cash"})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
