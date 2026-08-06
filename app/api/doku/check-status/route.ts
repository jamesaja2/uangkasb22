import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { db } from "@/lib/db"
import { invoices, paymentLogs, billingPeriods, settings } from "@/lib/db/schema"
import { eq } from "drizzle-orm"
import { checkDokuOrderStatus } from "@/lib/doku"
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

    // Jika di database sudah lunas
    if (inv.status === "paid") {
      return NextResponse.json({ success: true, status: "paid", updated: false })
    }

    // Jika belum ada pesanan DOKU yang dibuat
    if (!inv.dokuOrderId) {
      return NextResponse.json({ success: true, status: inv.status, message: "Belum ada kode transaksi DOKU" })
    }

    // Cek langsung ke server DOKU
    const dokuResult = await checkDokuOrderStatus(inv.dokuOrderId)
    if (!dokuResult) {
      return NextResponse.json({ 
        success: false, 
        error: "Gagal menghubungi server DOKU atau status pesanan belum tersedia" 
      }, { status: 502 })
    }

    const txStatus = dokuResult.transaction?.status?.toUpperCase() || dokuResult.order?.status?.toUpperCase()

    if (txStatus === "SUCCESS" || txStatus === "DONE" || txStatus === "PAID") {
      await db.update(invoices).set({
        status: "paid",
        paymentMethod: "qris",
        paidAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(invoices.id, inv.id))

      const existingLog = await db
        .select()
        .from(paymentLogs)
        .where(eq(paymentLogs.invoiceId, inv.id))
        .limit(1)

      if (existingLog.length === 0) {
        await db.insert(paymentLogs).values({
          id: randomUUID(),
          invoiceId: inv.id,
          memberEmail: inv.memberEmail,
          amount: inv.totalAmount || (inv.baseAmount + inv.penaltyAmount + inv.mdrAmount),
          method: "qris",
          status: "paid",
          note: `DOKU QRIS - verifikasi manual status untuk order ${inv.dokuOrderId}`,
        })

        const [period] = await db.select().from(billingPeriods).where(eq(billingPeriods.id, inv.billingPeriodId)).limit(1)
        const [cfg] = await db.select().from(settings).limit(1)
        await sendPaymentSuccessEmail({
          to: inv.memberEmail,
          orgName: cfg?.organizationName ?? "KasKu Arisan",
          month: period?.month,
          year: period?.year,
          amount: inv.totalAmount || (inv.baseAmount + inv.penaltyAmount + inv.mdrAmount),
          method: "QRIS DOKU",
          paidAt: new Date(),
          invoiceId: inv.id,
        })
      }

      return NextResponse.json({ success: true, status: "paid", updated: true, dokuResult })
    }

    return NextResponse.json({ 
      success: true, 
      status: inv.status, 
      dokuStatus: txStatus || "PENDING",
      message: txStatus ? `Status DOKU: ${txStatus}` : "Pembayaran belum dikonfirmasi DOKU" 
    })
  } catch (err: any) {
    console.error("[DOKU Check Status API Error]:", err)
    return NextResponse.json({ error: err.message || "Terjadi kesalahan sistem" }, { status: 500 })
  }
}
