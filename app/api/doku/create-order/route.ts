import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { db } from "@/lib/db"
import { invoices, members, billingPeriods, settings } from "@/lib/db/schema"
import { eq, and } from "drizzle-orm"
import { createDynamicQris, type QrisItem } from "@/lib/payment-gateway"
import { checkAndApplyPenalties } from "@/lib/penalty"
import { ensureDbInitialized } from "@/lib/db/init"
import { calculateQrisMdr, getInvoiceTitle } from "@/lib/utils"

function resolveAppUrl(req: NextRequest, clientUrl?: string): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")
  }
  const originHeader = req.headers.get("origin") || req.headers.get("referer")
  let derivedUrl = clientUrl
  if (!derivedUrl && originHeader) {
    try {
      derivedUrl = new URL(originHeader).origin
    } catch {
      // ignore invalid URL
    }
  }
  return (derivedUrl || "https://kas.jamestimothy.com").replace(/\/$/, "")
}

export async function POST(req: NextRequest) {
  await ensureDbInitialized()

  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { invoiceId, appUrl: clientUrl } = await req.json()
  if (!invoiceId) return NextResponse.json({ error: "invoiceId required" }, { status: 400 })

  // Pastikan denda keterlambatan dihitung terbaru sebelum bayar
  await checkAndApplyPenalties(session.user.email)

  const [row] = await db
    .select({ invoice: invoices, period: billingPeriods, member: members })
    .from(invoices)
    .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
    .leftJoin(members, eq(invoices.memberEmail, members.email))
    .where(and(eq(invoices.id, invoiceId), eq(invoices.memberEmail, session.user.email)))
    .limit(1)

  if (!row) return NextResponse.json({ error: "Invoice tidak ditemukan" }, { status: 404 })
  if (row.invoice.status === "paid") return NextResponse.json({ error: "Invoice sudah lunas" }, { status: 400 })

  const cfg = await db.select().from(settings).limit(1)
  const mdrPct = Number(cfg[0]?.mdrPercent ?? 0.7)
  const orgName = cfg[0]?.organizationName ?? "KasKu Arisan"

  const netAmount = row.invoice.baseAmount + row.invoice.penaltyAmount
  const { mdrAmount, grossAmount } = calculateQrisMdr(netAmount, mdrPct)
  const titleLabel = getInvoiceTitle(row.invoice, row.period)
  const appUrl = resolveAppUrl(req, clientUrl)

  const items: QrisItem[] = [
    { name: titleLabel, qty: 1, price: row.invoice.baseAmount },
  ]
  if (row.invoice.penaltyAmount > 0) {
    items.push({
      name: `Denda Keterlambatan (${row.invoice.penaltyWeeks} minggu)`,
      qty: 1,
      price: row.invoice.penaltyAmount,
    })
  }
  if (mdrAmount > 0) {
    items.push({
      name: `Biaya Layanan QRIS (${mdrPct}%)`,
      qty: 1,
      price: mdrAmount,
    })
  }

  try {
    const qris = await createDynamicQris({
      amount: grossAmount,
      external_id: invoiceId,
      customer_name: row.member?.name || session.user.name || session.user.email,
      customer_email: session.user.email,
      customer_phone: row.member?.phone || undefined,
      items,
      notes: `${titleLabel} - ${orgName}`,
      webhook_url: `${appUrl}/api/webhook/qris`,
      redirect_url: `${appUrl}/member/invoices/${invoiceId}`,
    })

    await db.update(invoices).set({
      dokuOrderId: qris.trx_id,
      dokuPaymentUrl: qris.qris_url,
      mdrAmount,
      totalAmount: grossAmount,
      updatedAt: new Date(),
    }).where(eq(invoices.id, invoiceId))

    return NextResponse.json({
      paymentUrl: qris.qris_url,
      orderId: qris.trx_id,
      qrisId: qris.qris_id,
      expiresAt: qris.expires_at,
      totalAmount: grossAmount,
    })
  } catch (err: any) {
    console.error("[Payment Gateway] create-order error:", err)
    return NextResponse.json({ error: err.message || "Gagal membuat QRIS" }, { status: 500 })
  }
}
