import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { db } from "@/lib/db"
import { invoices, billingPeriods, settings } from "@/lib/db/schema"
import { eq, and, inArray } from "drizzle-orm"
import { createDynamicQris } from "@/lib/payment-gateway"
import { checkAndApplyPenalties } from "@/lib/penalty"

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { invoiceIds } = await req.json()
  if (!invoiceIds || !Array.isArray(invoiceIds) || invoiceIds.length === 0) {
    return NextResponse.json({ error: "invoiceIds required" }, { status: 400 })
  }

  // Otomatis pastikan denda keterlambatan dihitung terbaru sebelum bayar
  await checkAndApplyPenalties(session.user.email)

  // Get invoices and verify ownership
  const rows = await db
    .select({ invoice: invoices, period: billingPeriods })
    .from(invoices)
    .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
    .where(and(inArray(invoices.id, invoiceIds), eq(invoices.memberEmail, session.user.email)))

  if (rows.length !== invoiceIds.length) {
    return NextResponse.json({ error: "Satu atau lebih tagihan tidak ditemukan atau bukan milik Anda" }, { status: 404 })
  }

  if (rows.some((row) => row.invoice.status === "paid")) {
    return NextResponse.json({ error: "Beberapa tagihan sudah lunas, muat ulang halaman" }, { status: 400 })
  }

  const cfg = await db.select().from(settings).limit(1)
  const mdrPct = Number(cfg[0]?.mdrPercent ?? 0.7)

  let totalWithMdr = 0
  const rowTotals = rows.map((row) => {
    const rowBaseTotal = row.invoice.baseAmount + row.invoice.penaltyAmount
    const rowTotal = mdrPct > 0 ? Math.ceil(rowBaseTotal / (1 - mdrPct / 100)) : rowBaseTotal
    const rowMdr = rowTotal - rowBaseTotal
    totalWithMdr += rowTotal
    return { id: row.invoice.id, rowTotal, rowMdr }
  })

  try {
    const qris = await createDynamicQris(totalWithMdr)

    for (const item of rowTotals) {
      await db.update(invoices).set({
        dokuOrderId: qris.trx_id,
        dokuPaymentUrl: qris.qris_url,
        mdrAmount: item.rowMdr,
        totalAmount: item.rowTotal,
        updatedAt: new Date(),
      }).where(eq(invoices.id, item.id))
    }

    return NextResponse.json({
      paymentUrl: qris.qris_url,
      orderId: qris.trx_id,
      qrisId: qris.qris_id,
      expiresAt: qris.expires_at,
      totalAmount: totalWithMdr,
    })
  } catch (err: any) {
    console.error("[Payment Gateway] create-multi-order error:", err)
    return NextResponse.json({ error: err.message || "Gagal membuat QRIS" }, { status: 500 })
  }
}
