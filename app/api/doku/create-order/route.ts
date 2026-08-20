import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { db } from "@/lib/db"
import { invoices, members, billingPeriods, settings } from "@/lib/db/schema"
import { eq, and } from "drizzle-orm"
import { createQrisOrder } from "@/lib/doku"
import { checkAndApplyPenalties } from "@/lib/penalty"

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { invoiceId, forceCreate, appUrl: clientUrl } = await req.json()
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

  // Jika sudah ada payment URL sebelumnya, jangan membuat tagihan DOKU baru terus menerus!
  if (!forceCreate && row.invoice.dokuPaymentUrl && row.invoice.dokuOrderId) {
    return NextResponse.json({
      paymentUrl: row.invoice.dokuPaymentUrl,
      orderId: row.invoice.dokuOrderId,
      totalAmount: row.invoice.totalAmount || (row.invoice.baseAmount + row.invoice.penaltyAmount + row.invoice.mdrAmount)
    })
  }

  const cfg = await db.select().from(settings).limit(1)
  const mdrPct = Number(cfg[0]?.mdrPercent ?? 0.7)
  const baseTotal = row.invoice.baseAmount + row.invoice.penaltyAmount
  
  // Hitung jumlah kotor (gross) agar setelah dipotong MDR, nilainya persis sama dengan baseTotal
  const totalWithMdr = Math.ceil(baseTotal / (1 - (mdrPct / 100)))
  const mdrAmount = totalWithMdr - baseTotal

  const MONTHS_ID = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"]
  const periodStr = row.period
    ? `${MONTHS_ID[(row.period.month ?? 1) - 1]} ${row.period.year}`
    : "Iuran Kas"

  const orderId = `KAS-${invoiceId.substring(0, 8).toUpperCase()}-${Date.now()}`

  // Gunakan URL dari browser klien atau domain resmi agar DOKU tidak pernah redirect ke .vercel.app
  const originHeader = req.headers.get("origin") || req.headers.get("referer")
  let derivedUrl = clientUrl
  if (!derivedUrl && originHeader) {
    try {
      derivedUrl = new URL(originHeader).origin
    } catch {
      // abaikan kesalahan URL
    }
  }
  const appUrl = derivedUrl || "https://kas.jamestimothy.com"

  try {
    const result = await createQrisOrder({
      orderId,
      amount: totalWithMdr,
      email: session.user.email,
      name: session.user.name || session.user.email,
      description: `Iuran Kas ${periodStr} - ${cfg[0]?.organizationName ?? "KasKu"}`,
      invoiceId,
      appUrl,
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
