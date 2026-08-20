import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { db } from "@/lib/db"
import { invoices, billingPeriods, settings } from "@/lib/db/schema"
import { eq, and, inArray } from "drizzle-orm"
import { createQrisOrder } from "@/lib/doku"
import { checkAndApplyPenalties } from "@/lib/penalty"
import { randomUUID } from "crypto"

export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { invoiceIds, appUrl: clientUrl } = await req.json()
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

  const alreadyPaid = rows.some((row) => row.invoice.status === "paid")
  if (alreadyPaid) {
    return NextResponse.json({ error: "Beberapa tagihan sudah lunas, muat ulang halaman" }, { status: 400 })
  }

  const cfg = await db.select().from(settings).limit(1)
  const mdrPct = Number(cfg[0]?.mdrPercent ?? 0.7)
  
  let totalBaseAndPenalty = 0
  let descriptionMonths: string[] = []
  
  const MONTHS_ID = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"]

  rows.forEach((row) => {
    totalBaseAndPenalty += row.invoice.baseAmount + row.invoice.penaltyAmount
    if (row.period) {
      descriptionMonths.push(`${MONTHS_ID[(row.period.month ?? 1) - 1]} ${row.period.year.toString().substring(2)}`)
    }
  })

  // Calculate gross amount so merchant gets exactly totalBaseAndPenalty after MDR deduction
  const totalWithMdr = Math.ceil(totalBaseAndPenalty / (1 - (mdrPct / 100)))
  const mdrAmount = totalWithMdr - totalBaseAndPenalty

  const orderId = `MULTI-${randomUUID().substring(0, 8).toUpperCase()}-${Date.now()}`

  // Gunakan URL dari browser klien atau domain resmi
  const originHeader = req.headers.get("origin") || req.headers.get("referer")
  let derivedUrl = clientUrl
  if (!derivedUrl && originHeader) {
    try {
      derivedUrl = new URL(originHeader).origin
    } catch {
      // abaikan
    }
  }
  const appUrl = derivedUrl || "https://kas.jamestimothy.com"

  try {
    const result = await createQrisOrder({
      orderId,
      amount: totalWithMdr,
      email: session.user.email,
      name: session.user.name || session.user.email,
      description: `Bayar Kas ${descriptionMonths.join(", ")} - ${cfg[0]?.organizationName ?? "KasKu"}`,
      invoiceId: invoiceIds[0], // Return to the first invoice for callback_url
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

    // Save DOKU order info to ALL selected invoices
    // We also recalculate mdrAmount per invoice proportionally, or just save the total as combined.
    // For simplicity, we just divide mdrAmount by the number of invoices or calculate individually.
    
    // Calculate individual MDR to store in db correctly:
    for (const row of rows) {
      const rowBaseTotal = row.invoice.baseAmount + row.invoice.penaltyAmount
      const rowTotal = Math.ceil(rowBaseTotal / (1 - (mdrPct / 100)))
      const rowMdr = rowTotal - rowBaseTotal

      await db.update(invoices).set({
        dokuOrderId: orderId,
        dokuPaymentUrl: paymentUrl,
        mdrAmount: rowMdr,
        totalAmount: rowTotal,
        updatedAt: new Date(),
      }).where(eq(invoices.id, row.invoice.id))
    }

    return NextResponse.json({ paymentUrl, orderId, totalAmount: totalWithMdr })
  } catch (err: any) {
    console.error("[v0] DOKU multi-order error:", err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
