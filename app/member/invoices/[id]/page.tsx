import { getMyInvoice } from "@/app/actions/member"
import { StatusBadge } from "@/components/status-badge"
import { formatRupiah, calculateQrisMdr, getInvoiceTitle, getInvoiceDueDate } from "@/lib/utils"
import { format } from "date-fns"
import { id } from "date-fns/locale"
import { notFound } from "next/navigation"
import Link from "next/link"
import { PayButton } from "./pay-button"

import { db } from "@/lib/db"
import { settings } from "@/lib/db/schema"

export const dynamic = "force-dynamic"

export default async function InvoiceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ status?: string; trx_id?: string }>
}) {
  const { id: invoiceId } = await params
  const sp = await searchParams
  const row = await getMyInvoice(invoiceId)
  if (!row) notFound()

  const cfg = await db.select().from(settings).limit(1)
  const mdrPct = Number(cfg[0]?.mdrPercent ?? 0.7)

  const { invoice, period } = row
  const isPaid = invoice.status === "paid"
  const titleLabel = getInvoiceTitle(invoice, period)
  const effectiveDueDate = getInvoiceDueDate(invoice, period)
  const isCustom = Boolean(invoice.isCustom || invoice.billingPeriodId === "custom")

  const netAmount = invoice.baseAmount + invoice.penaltyAmount
  const { mdrAmount: previewMdr, grossAmount: previewGross } = calculateQrisMdr(netAmount, mdrPct)

  const paidMdr = isPaid && invoice.paymentMethod === "qris" ? invoice.mdrAmount : 0
  const paidTotal = netAmount + paidMdr

  return (
    <div className="max-w-lg mx-auto space-y-6">
      {/* Back */}
      <Link
        href="/member/invoices"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
        Kembali
      </Link>

      {/* Invoice card */}
      <div className="bg-card rounded-2xl border border-border overflow-hidden">
        {/* Header */}
        <div className="bg-primary px-6 py-6">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-primary-foreground/70 text-xs uppercase tracking-wide font-medium">
                {isCustom ? "Tagihan Khusus" : "Tagihan Kas"}
              </p>
              <h1 className="font-heading text-xl font-bold text-primary-foreground mt-0.5">
                {titleLabel}
              </h1>
            </div>
            <StatusBadge status={invoice.status as any} />
          </div>
        </div>

        {/* Details */}
        <div className="px-6 py-5 space-y-4">
          <div className="grid grid-cols-2 gap-y-3 text-sm">
            <span className="text-muted-foreground">{isCustom ? "Nominal Pokok" : "Iuran Pokok"}</span>
            <span className="text-right font-semibold text-foreground">{formatRupiah(invoice.baseAmount)}</span>

            {invoice.penaltyAmount > 0 && (
              <>
                <span className="text-muted-foreground">
                  Denda ({invoice.penaltyWeeks} minggu)
                </span>
                <span className="text-right font-semibold text-red-600">{formatRupiah(invoice.penaltyAmount)}</span>
              </>
            )}

            <div className="col-span-2 border-t border-border my-1" />

            <span className="text-muted-foreground">Subtotal</span>
            <span className="text-right font-semibold text-foreground">
              {formatRupiah(netAmount)}
            </span>

            {!isPaid && previewMdr > 0 && (
              <>
                <span className="text-muted-foreground text-xs">
                  Biaya Layanan QRIS ({mdrPct}%)
                  <br />
                  <span className="text-muted-foreground/60">Dibebankan ke pembayar</span>
                </span>
                <span className="text-right font-semibold text-foreground">
                  {formatRupiah(previewMdr)}
                </span>
              </>
            )}

            {isPaid && paidMdr > 0 && (
              <>
                <span className="text-muted-foreground text-xs">Biaya Layanan QRIS</span>
                <span className="text-right font-semibold text-foreground">
                  {formatRupiah(paidMdr)}
                </span>
              </>
            )}

            <div className="col-span-2 border-t border-border my-1" />

            <span className="font-bold text-foreground">
              {isPaid
                ? `Total Dibayar (${invoice.paymentMethod === "cash" ? "Tunai" : "QRIS"})`
                : "Total Bayar (QRIS)"}
            </span>
            <span className="text-right font-heading font-bold text-xl text-foreground">
              {formatRupiah(isPaid ? paidTotal : previewGross)}
            </span>
          </div>

          {invoice.notes && (
            <div className="bg-muted/40 rounded-lg px-4 py-2.5 text-xs text-muted-foreground">
              Catatan: <span className="text-foreground font-medium">{invoice.notes}</span>
            </div>
          )}

          {/* Due date */}
          {effectiveDueDate && (
            <div className="bg-muted/50 rounded-lg px-4 py-3 text-sm">
              <span className="text-muted-foreground">Jatuh tempo: </span>
              <span className="font-semibold text-foreground">
                {format(effectiveDueDate, "d MMMM yyyy", { locale: id })}
              </span>
            </div>
          )}

          {/* Paid info */}
          {isPaid && invoice.paidAt && (
            <div className="bg-green-50 border border-green-200 rounded-lg px-4 py-3 text-sm space-y-1">
              <p className="font-semibold text-green-800">Lunas</p>
              <p className="text-green-700">
                Dibayar pada {format(new Date(invoice.paidAt), "d MMMM yyyy, HH:mm", { locale: id })}
              </p>
              <p className="text-green-700 capitalize">
                Metode: {invoice.paymentMethod === "cash" ? "Tunai (Cash)" : "QRIS"}
              </p>
            </div>
          )}

          {/* Pay button — uses exact previewGross so button & card & QRIS match 100% */}
          {!isPaid && (
            <PayButton
              invoiceId={invoice.id}
              amount={previewGross}
              dokuOrderId={invoice.dokuOrderId || undefined}
              autoCheck={Boolean(sp?.status === "PAID" || sp?.trx_id)}
            />
          )}
        </div>
      </div>

      {/* MDR note */}
      {!isPaid && (
        <p className="text-xs text-muted-foreground text-center">
          Biaya Layanan (MDR) dibebankan kepada pembayar untuk pembayaran via QRIS.
          <br />Pembayaran tunai ke bendahara tidak dikenakan biaya tambahan ({formatRupiah(netAmount)}).
        </p>
      )}
    </div>
  )
}
