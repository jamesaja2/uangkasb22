import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { invoices, paymentLogs, billingPeriods, settings, webhookLogs } from "@/lib/db/schema"
import { eq } from "drizzle-orm"
import { randomUUID } from "crypto"
import { sendPaymentSuccessEmail } from "@/lib/email"
import { ensureDbInitialized } from "@/lib/db/init"

export async function POST(req: NextRequest) {
  await ensureDbInitialized()

  const body = await req.text()
  const reqHeaders: Record<string, string> = {}
  req.headers.forEach((v, k) => { reqHeaders[k] = v })

  const ipAddress = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "unknown"
  const logId = randomUUID()

  let data: any
  try {
    data = JSON.parse(body)
  } catch (err: any) {
    // Record invalid json log
    await db.insert(webhookLogs).values({
      id: logId,
      provider: "doku",
      event: "callback",
      status: "FAILED",
      payload: body,
      headers: JSON.stringify(reqHeaders),
      responseStatus: 400,
      errorMessage: "Invalid JSON body",
      ipAddress,
      createdAt: new Date(),
    }).catch(console.error)

    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  // Extract order info from various possible DOKU payload structures (Checkout vs SNAP)
  const invoiceNumber = (
    data?.order?.invoice_number ||
    data?.originalPartnerReferenceNo ||
    data?.partnerReferenceNo ||
    data?.transaction?.original_request_id ||
    ""
  ) as string

  const rawStatus = (
    data?.transaction?.status ||
    data?.latestTransactionStatus ||
    data?.order?.status ||
    ""
  ) as string

  const transactionStatus = rawStatus.toUpperCase()

  // Insert initial webhook log
  await db.insert(webhookLogs).values({
    id: logId,
    provider: "doku",
    event: "PAYMENT_NOTIFICATION",
    orderId: invoiceNumber || null,
    status: "RECEIVED",
    payload: body,
    headers: JSON.stringify(reqHeaders),
    responseStatus: 200,
    ipAddress,
    createdAt: new Date(),
  }).catch(console.error)

  if (!invoiceNumber) {
    await db.update(webhookLogs).set({
      status: "FAILED",
      responseStatus: 400,
      errorMessage: "Missing invoice_number or reference number in payload",
    }).where(eq(webhookLogs.id, logId)).catch(console.error)

    return NextResponse.json({ error: "Missing invoice_number" }, { status: 400 })
  }

  // Find ALL invoices by dokuOrderId
  const invs = await db
    .select()
    .from(invoices)
    .where(eq(invoices.dokuOrderId, invoiceNumber))

  if (invs.length === 0) {
    await db.update(webhookLogs).set({
      status: "FAILED",
      responseStatus: 404,
      errorMessage: `Invoice with dokuOrderId ${invoiceNumber} not found in database`,
    }).where(eq(webhookLogs.id, logId)).catch(console.error)

    return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
  }

  const isSuccess = (
    transactionStatus === "SUCCESS" ||
    transactionStatus === "DONE" ||
    transactionStatus === "PAID" ||
    transactionStatus === "00"
  )

  if (isSuccess) {
    const [cfg] = await db.select().from(settings).limit(1)
    const orgName = cfg?.organizationName ?? "KasKu Arisan"

    for (const inv of invs) {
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
          note: `DOKU QRIS Webhook - order ${invoiceNumber}`,
        })

        // Send email in BACKGROUND (non-blocking) so webhook responds in milliseconds!
        ;(async () => {
          try {
            const [period] = await db.select().from(billingPeriods).where(eq(billingPeriods.id, inv.billingPeriodId)).limit(1)
            await sendPaymentSuccessEmail({
              to: inv.memberEmail,
              orgName: orgName,
              month: period?.month,
              year: period?.year,
              amount: inv.totalAmount,
              method: "QRIS DOKU",
              paidAt: new Date(),
              invoiceId: inv.id,
            })
          } catch (mailErr) {
            console.error("[Webhook Email Error]:", mailErr)
          }
        })()
      }
    }

    await db.update(webhookLogs).set({
      status: "SUCCESS",
      responseStatus: 200,
    }).where(eq(webhookLogs.id, logId)).catch(console.error)
  } else {
    // If not success (e.g. EXPIRED, CANCEL, PENDING)
    await db.update(webhookLogs).set({
      status: transactionStatus || "PENDING",
      responseStatus: 200,
    }).where(eq(webhookLogs.id, logId)).catch(console.error)
  }

  return NextResponse.json({ success: true, message: "Webhook processed" })
}
