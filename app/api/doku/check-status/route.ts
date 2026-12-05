import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { db } from "@/lib/db"
import { invoices, paymentLogs, billingPeriods, settings } from "@/lib/db/schema"
import { eq } from "drizzle-orm"
import { checkGatewayPayment } from "@/lib/payment-gateway"
import { randomUUID } from "crypto"
import { sendPaymentSuccessEmail } from "@/lib/email"

export async function POST(req: NextRequest) {
  try {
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

    // Ambil semua tagihan dengan trx_id yang sama (mendukung single maupun multi-invoice)
    const relatedInvoices = await db
      .select()
      .from(invoices)
      .where(eq(invoices.dokuOrderId, inv.dokuOrderId))

    const unpaidRelated = relatedInvoices.filter((r) => r.status !== "paid")
    const expectedAmount = unpaidRelated.reduce(
      (sum, r) => sum + (r.totalAmount || r.baseAmount + r.penaltyAmount + r.mdrAmount),
      0
    )

    const result = await checkGatewayPayment({
      amount: expectedAmount,
      trxId: inv.dokuOrderId,
    })

    if (result.paid) {
      const paidAt = result.transaction?.transaction_time
        ? new Date(result.transaction.transaction_time)
        : new Date()
      const [cfg] = await db.select().from(settings).limit(1)
      const issuer = result.transaction?.payer_issuer ? ` (${result.transaction.payer_issuer})` : ""

      for (const target of unpaidRelated) {
        await db.update(invoices).set({
          status: "paid",
          paymentMethod: "qris",
          paidAt,
          updatedAt: new Date(),
        }).where(eq(invoices.id, target.id))

        const existingLog = await db
          .select()
          .from(paymentLogs)
          .where(eq(paymentLogs.invoiceId, target.id))
          .limit(1)

        if (existingLog.length === 0) {
          const targetAmount = target.totalAmount || target.baseAmount + target.penaltyAmount + target.mdrAmount
          await db.insert(paymentLogs).values({
            id: randomUUID(),
            invoiceId: target.id,
            memberEmail: target.memberEmail,
            amount: targetAmount,
            method: "qris",
            status: "paid",
            note: `QRIS GoPay Merchant${issuer} - ${inv.dokuOrderId}`,
          })

          const [period] = target.billingPeriodId && target.billingPeriodId !== "custom"
            ? await db.select().from(billingPeriods).where(eq(billingPeriods.id, target.billingPeriodId)).limit(1)
            : [undefined]

          await sendPaymentSuccessEmail({
            to: target.memberEmail,
            orgName: cfg?.organizationName ?? "KasKu Arisan",
            month: period?.month,
            year: period?.year,
            title: target.title,
            amount: targetAmount,
            method: `QRIS${issuer}`,
            paidAt,
            invoiceId: target.id,
          })
        }
      }

      return NextResponse.json({
        success: true,
        status: "paid",
        updated: true,
        transaction: result.transaction,
      })
    }

    return NextResponse.json({
      success: true,
      status: inv.status,
      dokuStatus: "PENDING",
      message: "Pembayaran belum terdeteksi. Jika sudah transfer, tunggu beberapa detik lalu klik Cek Status lagi.",
    })
  } catch (err: any) {
    console.error("[Payment Gateway Check Status Error]:", err)
    return NextResponse.json({ error: err.message || "Terjadi kesalahan sistem" }, { status: 500 })
  }
}
