import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { db } from "@/lib/db"
import { invoices, billingPeriods, settings } from "@/lib/db/schema"
import { eq, and } from "drizzle-orm"
import { createDynamicQris } from "@/lib/payment-gateway"
import { checkAndApplyPenalties } from "@/lib/penalty"

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { invoiceId } = await req.json()
  if (!invoiceId) return NextResponse.json({ error: "invoiceId required" }, { status: 400 })

  // Otomatis pastikan denda keterlambatan dihitung terbaru sebelum bayar
  await checkAndApplyPenalties(session.user.email)

  // Get invoice and verify ownership
  const [row] = await db
    .select({ invoice: invoices, period: billingPeriods })
    .from(invoices)
    .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
    .where(and(eq(invoices.id, invoiceId), eq(invoices.memberEmail, session.user.email)))
    .limit(1)

  if (!row) return NextResponse.json({ error: "Invoice tidak ditemukan" }, { status: 404 })
  if (row.invoice.status === "paid") return NextResponse.json({ error: "Invoice sudah lunas" }, { status: 400 })

  const cfg = await db.select().from(settings).limit(1)
  const mdrPct = Number(cfg[0]?.mdrPercent ?? 0.7)
  const baseTotal = row.invoice.baseAmount + row.invoice.penaltyAmount

  // Hitung jumlah kotor (gross) agar setelah dipotong MDR, nilainya persis sama dengan baseTotal
  const totalWithMdr = mdrPct > 0 ? Math.ceil(baseTotal / (1 - mdrPct / 100)) : baseTotal
  const mdrAmount = totalWithMdr - baseTotal

  try {
    // Selalu buat QRIS baru karena masa berlaku QRIS adalah 5 menit
    const qris = await createDynamicQris(totalWithMdr)

    await db.update(invoices).set({
      dokuOrderId: qris.trx_id,
      dokuPaymentUrl: qris.qris_url,
      mdrAmount,
      totalAmount: totalWithMdr,
      updatedAt: new Date(),
    }).where(eq(invoices.id, invoiceId))

    return NextResponse.json({
      paymentUrl: qris.qris_url,
      orderId: qris.trx_id,
      qrisId: qris.qris_id,
      expiresAt: qris.expires_at,
      totalAmount: totalWithMdr,
    })
  } catch (err: any) {
    console.error("[Payment Gateway] create-order error:", err)
    return NextResponse.json({ error: err.message || "Gagal membuat QRIS" }, { status: 500 })
  }
}
