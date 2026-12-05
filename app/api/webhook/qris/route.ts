import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { invoices, paymentLogs, billingPeriods, settings, webhookLogs } from "@/lib/db/schema"
import { eq, and, ne } from "drizzle-orm"
import { randomUUID } from "crypto"
import { sendPaymentSuccessEmail } from "@/lib/email"
import { ensureDbInitialized } from "@/lib/db/init"
import { checkGatewayPayment, getWebhookSecret, verifyWebhookSignature } from "@/lib/payment-gateway"

export async function handleQrisWebhook(req: NextRequest) {
  await ensureDbInitialized()

  const rawBody = await req.text()
  const reqHeaders: Record<string, string> = {}
  req.headers.forEach((v, k) => {
    reqHeaders[k] = v
  })

  const ipAddress = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "unknown"
  const logId = randomUUID()

  let data: any
  try {
    data = JSON.parse(rawBody)
  } catch {
    await db.insert(webhookLogs).values({
      id: logId,
      provider: "qris-gateway",
      event: req.headers.get("x-gateway-event") || "invalid_json",
      status: "FAILED",
      payload: rawBody,
      headers: JSON.stringify(reqHeaders),
      responseStatus: 400,
      errorMessage: "Invalid JSON body",
      ipAddress,
      createdAt: new Date(),
    }).catch(console.error)

    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const eventName = (data?.event || req.headers.get("x-gateway-event") || "payment.paid") as string
  const trxId = (data?.trx_id || req.headers.get("x-gateway-trx-id") || "") as string
  const externalId = (data?.external_id || "") as string
  const rawStatus = String(data?.status || "").toUpperCase()

  await db.insert(webhookLogs).values({
    id: logId,
    provider: "qris-gateway",
    event: eventName,
    orderId: trxId || externalId || null,
    status: "RECEIVED",
    payload: rawBody,
    headers: JSON.stringify(reqHeaders),
    responseStatus: 200,
    ipAddress,
    createdAt: new Date(),
  }).catch(console.error)

  // 1. Verify HMAC-SHA256 signature if GATEWAY_WEBHOOK_SECRET is configured
  const secret = getWebhookSecret()
  const signature = req.headers.get("x-webhook-signature")
  if (secret) {
    if (!verifyWebhookSignature(rawBody, signature)) {
      await db.update(webhookLogs).set({
        status: "FAILED",
        responseStatus: 401,
        errorMessage: "Invalid X-Webhook-Signature",
      }).where(eq(webhookLogs.id, logId)).catch(console.error)

      return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
    }
  }

  if (!trxId && !externalId) {
    await db.update(webhookLogs).set({
      status: "FAILED",
      responseStatus: 400,
      errorMessage: "Missing trx_id and external_id in webhook payload",
    }).where(eq(webhookLogs.id, logId)).catch(console.error)

    return NextResponse.json({ error: "Missing trx_id" }, { status: 400 })
  }

  // 2. Find matching invoices by trx_id (stored in dokuOrderId), fallback to external_id
  let invs = trxId
    ? await db.select().from(invoices).where(eq(invoices.dokuOrderId, trxId))
    : []

  if (invs.length === 0 && externalId && !externalId.startsWith("MULTI-")) {
    invs = await db.select().from(invoices).where(eq(invoices.id, externalId))
  }

  if (invs.length === 0) {
    await db.update(webhookLogs).set({
      status: "FAILED",
      responseStatus: 404,
      errorMessage: `Invoice with trx_id=${trxId} / external_id=${externalId} not found`,
    }).where(eq(webhookLogs.id, logId)).catch(console.error)

    return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
  }

  const isPaidEvent =
    eventName === "payment.paid" ||
    rawStatus === "PAID" ||
    rawStatus === "SUCCESS"

  if (isPaidEvent) {
    // Fallback anti-spoofing: if GATEWAY_WEBHOOK_SECRET is not set, confirm directly with POST /check-payment
    if (!secret && trxId) {
      try {
        const verifyRes = await checkGatewayPayment({ trxId })
        if (!verifyRes.paid && String(verifyRes.status || "").toUpperCase() !== "PAID") {
          await db.update(webhookLogs).set({
            status: "FAILED",
            responseStatus: 400,
            errorMessage: "Server-to-server verification reported transaction is not PAID",
          }).where(eq(webhookLogs.id, logId)).catch(console.error)

          return NextResponse.json({ error: "Payment not verified as PAID" }, { status: 400 })
        }
      } catch (verifyErr: any) {
        await db.update(webhookLogs).set({
          status: "FAILED",
          responseStatus: 502,
          errorMessage: `Verification error: ${verifyErr?.message || String(verifyErr)}`,
        }).where(eq(webhookLogs.id, logId)).catch(console.error)

        return NextResponse.json({ error: "Failed to verify payment with gateway" }, { status: 502 })
      }
    }

    const paidAt = data?.paid_at ? new Date(data.paid_at) : new Date()
    const issuer = data?.transaction?.payer_issuer ? ` (${data.transaction.payer_issuer})` : ""
    const [cfg] = await db.select().from(settings).limit(1)
    const orgName = cfg?.organizationName ?? "KasKu Arisan"

    for (const inv of invs) {
      const paidGrossAmount = inv.baseAmount + inv.penaltyAmount + inv.mdrAmount

      // Atomic conditional update to prevent duplicate logs/emails on concurrent requests
      const updated = await db
        .update(invoices)
        .set({
          status: "paid",
          paymentMethod: "qris",
          totalAmount: paidGrossAmount,
          paidAt,
          updatedAt: new Date(),
        })
        .where(and(eq(invoices.id, inv.id), ne(invoices.status, "paid")))
        .returning({ id: invoices.id })

      if (updated.length > 0) {
        await db.insert(paymentLogs).values({
          id: randomUUID(),
          invoiceId: inv.id,
          memberEmail: inv.memberEmail,
          amount: paidGrossAmount,
          method: "qris",
          status: "paid",
          note: `QRIS Webhook${issuer} - ${trxId || externalId}`,
        })

        try {
          const [period] = inv.billingPeriodId && inv.billingPeriodId !== "custom"
            ? await db.select().from(billingPeriods).where(eq(billingPeriods.id, inv.billingPeriodId)).limit(1)
            : [undefined]

          await sendPaymentSuccessEmail({
            to: inv.memberEmail,
            orgName,
            month: period?.month,
            year: period?.year,
            title: inv.title,
            amount: paidGrossAmount,
            method: `QRIS${issuer}`,
            paidAt,
            invoiceId: inv.id,
          })
        } catch (mailErr) {
          console.error("[Webhook Email Error]:", mailErr)
        }
      }
    }

    await db.update(webhookLogs).set({
      status: "SUCCESS",
      responseStatus: 200,
    }).where(eq(webhookLogs.id, logId)).catch(console.error)
  } else {
    await db.update(webhookLogs).set({
      status: rawStatus || "PENDING",
      responseStatus: 200,
    }).where(eq(webhookLogs.id, logId)).catch(console.error)
  }

  return NextResponse.json({ received: true })
}

export async function POST(req: NextRequest) {
  return handleQrisWebhook(req)
}
