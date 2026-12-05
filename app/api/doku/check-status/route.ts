import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { db } from "@/lib/db"
import { invoices, paymentLogs, billingPeriods, settings } from "@/lib/db/schema"
import { eq, and, ne } from "drizzle-orm"
import { checkGatewayPayment } from "@/lib/payment-gateway"
import { randomUUID } from "crypto"
import { sendPaymentSuccessEmail } from "@/lib/email"
import { ensureDbInitialized } from "@/lib/db/init"

export async function POST(req: NextRequest) {
  try {
    await ensureDbInitialized()

    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { invoiceId } = await req.json()
    if (!invoiceId) {
      return NextResponse.json({ error: "invoiceId required" }, { status: 400 })
    }

    const [inv] = await db
      .select()
      .from(invoices)
      .where(eq(invoices.id, invoiceId))
      .limit(1)

    if (!inv) {
      return NextResponse.json({ error: "Invoice tidak ditemukan" }, { status: 404 })
    }

    if (inv.status === "paid") {
      return NextResponse.json({ success: true, status: "paid", updated: false })
    }

    if (!inv.dokuOrderId) {
      return NextResponse.json({
        success: true,
        status: inv.status,
        message: "Belum ada transaksi QRIS yang dibuat. Klik Bayar via QRIS terlebih dahulu.",
      })
    }

    // Cek server-to-server menggunakan POST /check-payment { trx_id }
    const result = await checkGatewayPayment({
      trxId: inv.dokuOrderId,
    })

    const isPaid = result.paid || String(result.status || "").toUpperCase() === "PAID"

    if (isPaid) {
      const relatedInvoices = await db
        .select()
        .from(invoices)
        .where(eq(invoices.dokuOrderId, inv.dokuOrderId))

      const paidAt = result.transaction?.transaction_time
        ? new Date(result.transaction.transaction_time)
        : new Date()
      const [cfg] = await db.select().from(settings).limit(1)
      const orgName = cfg?.organizationName ?? "KasKu Arisan"
      const issuer = result.transaction?.payer_issuer ? ` (${result.transaction.payer_issuer})` : ""

      let anyUpdated = false

      for (const target of relatedInvoices) {
        const paidGrossAmount = target.baseAmount + target.penaltyAmount + target.mdrAmount

        // Atomic conditional update agar tidak bentrok dengan Webhook
        const updated = await db
          .update(invoices)
          .set({
            status: "paid",
            paymentMethod: "qris",
            totalAmount: paidGrossAmount,
            paidAt,
            updatedAt: new Date(),
          })
          .where(and(eq(invoices.id, target.id), ne(invoices.status, "paid")))
          .returning({ id: invoices.id })

        if (updated.length > 0) {
          anyUpdated = true
          await db.insert(paymentLogs).values({
            id: randomUUID(),
            invoiceId: target.id,
            memberEmail: target.memberEmail,
            amount: paidGrossAmount,
            method: "qris",
            status: "paid",
            note: `QRIS Check-Status${issuer} - ${inv.dokuOrderId}`,
          })

          const [period] = target.billingPeriodId && target.billingPeriodId !== "custom"
            ? await db.select().from(billingPeriods).where(eq(billingPeriods.id, target.billingPeriodId)).limit(1)
            : [undefined]

          await sendPaymentSuccessEmail({
            to: target.memberEmail,
            orgName,
            month: period?.month,
            year: period?.year,
            title: target.title,
            amount: paidGrossAmount,
            method: `QRIS${issuer}`,
            paidAt,
            invoiceId: target.id,
          })
        }
      }

      return NextResponse.json({
        success: true,
        status: "paid",
        updated: anyUpdated,
        transaction: result.transaction,
      })
    }

    const gatewayStatus = String(result.status || "PENDING").toUpperCase()
    const statusMsg =
      gatewayStatus === "EXPIRED"
        ? "Kode QRIS sebelumnya sudah kedaluwarsa (lewat 5 menit). Silakan klik Bayar via QRIS untuk membuat kode baru."
        : "Pembayaran belum terdeteksi. Jika sudah transfer, tunggu beberapa detik lalu klik Cek Status lagi."

    return NextResponse.json({
      success: true,
      status: inv.status,
      dokuStatus: gatewayStatus,
      message: statusMsg,
    })
  } catch (err: any) {
    console.error("[Payment Gateway Check Status Error]:", err)
    return NextResponse.json({ error: err.message || "Terjadi kesalahan sistem" }, { status: 500 })
  }
}
