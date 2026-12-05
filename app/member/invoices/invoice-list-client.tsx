"use client"

import { useState } from "react"
import Link from "next/link"
import { format } from "date-fns"
import { id } from "date-fns/locale"
import { StatusBadge } from "@/components/status-badge"
import { formatRupiah, calculateQrisMdr, getInvoiceTitle, getInvoiceDueDate } from "@/lib/utils"

interface InvoiceRow {
  invoice: any
  period: any
}

export function InvoiceListClient({ rows, mdrPct = 0.7 }: { rows: InvoiceRow[]; mdrPct?: number }) {
  const [selectedInvoices, setSelectedInvoices] = useState<string[]>([])
  const [isPaying, setIsPaying] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggleSelection = (invoiceId: string) => {
    setSelectedInvoices((prev) =>
      prev.includes(invoiceId)
        ? prev.filter((item) => item !== invoiceId)
        : [...prev, invoiceId]
    )
  }

  const selectedRows = rows.filter((r) => selectedInvoices.includes(r.invoice.id))
  const combinedNet = selectedRows.reduce(
    (sum, r) => sum + r.invoice.baseAmount + r.invoice.penaltyAmount,
    0
  )
  const { mdrAmount: totalMdr, grossAmount: totalAmountToPay } = calculateQrisMdr(combinedNet, mdrPct)

  const handlePaySelected = async () => {
    if (selectedInvoices.length === 0) return
    setIsPaying(true)
    setError(null)

    try {
      const res = await fetch("/api/doku/create-multi-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceIds: selectedInvoices,
          appUrl: window.location.origin,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Gagal membuat pembayaran QRIS")

      if (data.paymentUrl) {
        window.location.href = data.paymentUrl
      } else {
        throw new Error("URL pembayaran tidak ditemukan")
      }
    } catch (err: any) {
      setError(err.message)
      setIsPaying(false)
    }
  }

  return (
    <div className="relative pb-24">
      <div className="bg-card rounded-2xl border border-border overflow-hidden">
        {rows.length === 0 ? (
          <div className="py-16 text-center">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-muted mb-3">
              <svg className="w-6 h-6 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <p className="text-sm font-medium text-foreground">Belum ada tagihan</p>
            <p className="text-xs text-muted-foreground mt-1">Admin belum membuat tagihan untuk Anda</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {rows.map(({ invoice, period }) => {
              const isUnpaid = invoice.status === "unpaid" || invoice.status === "overdue"
              const isSelected = selectedInvoices.includes(invoice.id)
              const titleLabel = getInvoiceTitle(invoice, period)
              const dueDate = getInvoiceDueDate(invoice, period)
              const isCustom = Boolean(invoice.isCustom || invoice.billingPeriodId === "custom")

              return (
                <div
                  key={invoice.id}
                  className={`flex items-center gap-4 px-5 py-4 transition-colors ${isSelected ? "bg-primary/5" : "hover:bg-secondary/50"}`}
                >
                  {isUnpaid ? (
                    <div className="flex-shrink-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelection(invoice.id)}
                        className="w-5 h-5 rounded border-gray-300 text-primary focus:ring-primary cursor-pointer"
                      />
                    </div>
                  ) : (
                    <div className="w-5" />
                  )}

                  <Link href={`/member/invoices/${invoice.id}`} className="flex-1 min-w-0 flex items-center justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {isCustom ? `✨ ${titleLabel}` : titleLabel}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Jatuh tempo:{" "}
                        {dueDate ? format(dueDate, "d MMMM yyyy", { locale: id }) : "—"}
                      </p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-sm font-bold text-foreground">
                        {formatRupiah(invoice.baseAmount + invoice.penaltyAmount)}
                      </p>
                      {invoice.penaltyAmount > 0 && (
                        <p className="text-xs text-red-500">+denda {formatRupiah(invoice.penaltyAmount)}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <StatusBadge status={invoice.status as any} />
                      <svg className="w-4 h-4 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                    </div>
                  </Link>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Sticky Bottom Bar for Multi-Pay */}
      {selectedInvoices.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 md:left-64 bg-background/90 backdrop-blur-md border-t border-border p-4 shadow-lg z-50">
          <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <p className="text-sm text-muted-foreground">
                <span className="font-semibold text-foreground">{selectedInvoices.length}</span> tagihan dipilih
              </p>
              <p className="text-lg font-bold text-foreground">
                Total QRIS: {formatRupiah(totalAmountToPay)}
              </p>
              <p className="text-xs text-muted-foreground">
                Subtotal {formatRupiah(combinedNet)} + Biaya layanan QRIS {formatRupiah(totalMdr)}
              </p>
            </div>

            <div className="flex items-center gap-4 w-full sm:w-auto">
              {error && <span className="text-xs text-destructive font-medium">{error}</span>}
              <button
                onClick={handlePaySelected}
                disabled={isPaying}
                className="w-full sm:w-auto px-6 py-3 bg-primary text-primary-foreground font-semibold rounded-xl hover:bg-primary/90 transition-colors shadow-sm disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {isPaying ? (
                  <>
                    <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                    Memproses...
                  </>
                ) : (
                  `Bayar Sekaligus (${selectedInvoices.length})`
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
