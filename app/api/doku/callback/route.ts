import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { invoices, paymentLogs, billingPeriods, settings } from "@/lib/db/schema"
import { eq } from "drizzle-orm"
import { randomUUID } from "crypto"
import { sendPaymentSuccessEmail } from "@/lib/email"

export async function POST(req: NextRequest) {
  const body = await req.text()
  const reqHeaders: Record<string, string> = {}
  req.headers.forEach((v, k) => { reqHeaders[k] = v })

  let data: any
  try {
    data = JSON.parse(body)
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  // Extract order info
  const invoiceNumber = data?.order?.invoice_number as string
  const transactionStatus = data?.transaction?.status as string

  if (!invoiceNumber) {
    return NextResponse.json({ error: "Missing invoice_number" }, { status: 400 })
  }

  // Find invoice by dokuOrderId
  const [inv] = await db
    .select()
    .from(invoices)
    .where(eq(invoices.dokuOrderId, invoiceNumber))
    .limit(1)

  if (!inv) {
    return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
  }

  if (transactionStatus === "SUCCESS" || transactionStatus === "DONE") {
    if (inv.status !== "paid") {
      await db.update(invoices).set({
        status: "paid",
        paymentMethod: "qris",
        paidAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(invoices.id, inv.id))

      await db.insert(paymentLogs).values({
        id: randomUUID(),
        invoiceId: inv.id,
        memberEmail: inv.memberEmail,
        amount: inv.totalAmount,
        method: "qris",
        status: "paid",
        note: `DOKU QRIS - order ${invoiceNumber}`,
      })

      const [period] = await db.select().from(billingPeriods).where(eq(billingPeriods.id, inv.billingPeriodId)).limit(1)
      const [cfg] = await db.select().from(settings).limit(1)
      await sendPaymentSuccessEmail({
        to: inv.memberEmail,
        orgName: cfg?.organizationName ?? "KasKu Arisan",
        month: period?.month,
        year: period?.year,
        amount: inv.totalAmount,
        method: "QRIS DOKU",
        paidAt: new Date(),
        invoiceId: inv.id,
      })
    }
  }

  return NextResponse.json({ success: true })
}
