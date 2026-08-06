import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { db } from "@/lib/db"
import { invoices, members, billingPeriods, settings } from "@/lib/db/schema"
import { eq, and } from "drizzle-orm"
import { createQrisOrder } from "@/lib/doku"
import { randomUUID } from "crypto"

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { invoiceId } = await req.json()
  if (!invoiceId) return NextResponse.json({ error: "invoiceId required" }, { status: 400 })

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
  const mdrAmount = Math.ceil(baseTotal * (mdrPct / 100))
  const totalWithMdr = baseTotal + mdrAmount

  const MONTHS_ID = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"]
  const periodStr = row.period
    ? `${MONTHS_ID[(row.period.month ?? 1) - 1]} ${row.period.year}`
    : "Iuran Kas"

  const orderId = `KAS-${invoiceId.substring(0, 8).toUpperCase()}-${Date.now()}`

  try {
    const result = await createQrisOrder({
      orderId,
      amount: totalWithMdr,
      email: session.user.email,
      name: session.user.name || session.user.email,
      description: `Iuran Kas ${periodStr} - ${cfg[0]?.organizationName ?? "KasKu"}`,
      invoiceId,
    })

    const paymentUrl =
      result.response?.payment?.url ||
      result.payment?.url ||
      result.response?.payment_url ||
      ""

    if (!paymentUrl) {
      console.error("[DOKU] Response did not contain payment URL:", result)
      return NextResponse.json({ error: "Gagal mendapatkan URL pembayaran dari DOKU" }, { status: 500 })
    }

    // Save DOKU order info to invoice
    await db.update(invoices).set({
      dokuOrderId: orderId,
      dokuPaymentUrl: paymentUrl,
      mdrAmount,
      totalAmount: totalWithMdr,
      updatedAt: new Date(),
    }).where(eq(invoices.id, invoiceId))

    return NextResponse.json({ paymentUrl, orderId, totalAmount: totalWithMdr })
  } catch (err: any) {
    console.error("[v0] DOKU error:", err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
