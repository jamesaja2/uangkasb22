import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { db } from "@/lib/db"
import { invoices, members, billingPeriods, settings } from "@/lib/db/schema"
import { eq, and, inArray } from "drizzle-orm"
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

  const { invoiceIds, appUrl: clientUrl } = await req.json()
  if (!invoiceIds || !Array.isArray(invoiceIds) || invoiceIds.length === 0) {
    return NextResponse.json({ error: "invoiceIds required" }, { status: 400 })
  }

  await checkAndApplyPenalties(session.user.email)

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

  const [memberRow] = await db.select().from(members).where(eq(members.email, session.user.email)).limit(1)
  const cfg = await db.select().from(settings).limit(1)
  const mdrPct = Number(cfg[0]?.mdrPercent ?? 0.7)
  const orgName = cfg[0]?.organizationName ?? "KasKu Arisan"

  // Hitung MDR satu kali dari total gabungan agar 100% persis dengan tampilan di halaman daftar tagihan
  const combinedNet = rows.reduce((sum, r) => sum + r.invoice.baseAmount + r.invoice.penaltyAmount, 0)
  const { mdrAmount: totalMdr, grossAmount } = calculateQrisMdr(combinedNet, mdrPct)

  // Distribusi MDR proporsional ke masing-masing tagihan sehingga sum(rowTotal) === grossAmount tepat tanpa selisih Rp 1 pun
  let allocatedMdr = 0
  const rowBreakdowns = rows.map((row, idx) => {
    const rowNet = row.invoice.baseAmount + row.invoice.penaltyAmount
    let rowMdr = 0
    if (totalMdr > 0 && combinedNet > 0) {
      if (idx === rows.length - 1) {
        rowMdr = totalMdr - allocatedMdr
      } else {
        rowMdr = Math.floor((totalMdr * rowNet) / combinedNet)
        allocatedMdr += rowMdr
      }
    }
    return {
      id: row.invoice.id,
      title: getInvoiceTitle(row.invoice, row.period),
      rowNet,
      rowMdr,
      rowTotal: rowNet + rowMdr,
    }
  })

  const items: QrisItem[] = rowBreakdowns.map((b) => ({
    name: b.title,
    qty: 1,
    price: b.rowNet,
  }))
  if (totalMdr > 0) {
    items.push({
      name: `Biaya Layanan QRIS (${mdrPct}%)`,
      qty: 1,
      price: totalMdr,
    })
  }

  const appUrl = resolveAppUrl(req, clientUrl)
  const externalId = `MULTI-${invoiceIds[0].slice(0, 8).toUpperCase()}-${Date.now()}`

  try {
    const qris = await createDynamicQris({
      amount: grossAmount,
      external_id: externalId,
      customer_name: memberRow?.name || session.user.name || session.user.email,
      customer_email: session.user.email,
      customer_phone: memberRow?.phone || undefined,
      items,
      notes: `Pembayaran ${rows.length} tagihan - ${orgName}`,
      webhook_url: `${appUrl}/api/webhook/qris`,
      redirect_url: `${appUrl}/member/invoices/${invoiceIds[0]}`,
    })

    for (const item of rowBreakdowns) {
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
      totalAmount: grossAmount,
    })
  } catch (err: any) {
    console.error("[Payment Gateway] create-multi-order error:", err)
    return NextResponse.json({ error: err.message || "Gagal membuat QRIS" }, { status: 500 })
  }
}
