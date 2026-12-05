import { db } from "@/lib/db"
import { invoices, billingPeriods, settings } from "@/lib/db/schema"
import { eq, ne } from "drizzle-orm"

export async function checkAndApplyPenalties(memberEmail?: string) {
  try {
    const [cfg] = await db.select().from(settings).limit(1)
    const penaltyPerWeek = cfg?.penaltyPerWeek ?? 5000
    const mdrPct = Number(cfg?.mdrPercent ?? 0.7)
    const now = new Date()

    // Ambil seluruh tagihan yang belum lunas (status selain 'paid')
    const rows = await db
      .select({ invoice: invoices, period: billingPeriods })
      .from(invoices)
      .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
      .where(ne(invoices.status, "paid"))

    const targetRows = memberEmail
      ? rows.filter((r) => r.invoice.memberEmail.toLowerCase() === memberEmail.toLowerCase())
      : rows

    let updatedCount = 0
    const msPerWeek = 7 * 24 * 60 * 60 * 1000

    for (const { invoice: inv, period } of targetRows) {
      const effectiveDueDate = inv.dueDate
        ? new Date(inv.dueDate)
        : period?.dueDate
          ? new Date(period.dueDate)
          : null
      if (!effectiveDueDate) continue
      const dueDate = effectiveDueDate

      let weeksOverdue = 0
      let newStatus = inv.status

      if (now > dueDate) {
        // 1 minggu = 7 hari terhitungnya, keterlambatan dibulatkan ke atas (hari ke-1 s/d 7 = 1 minggu, dst)
        const msOverdue = now.getTime() - dueDate.getTime()
        weeksOverdue = Math.max(1, Math.ceil(msOverdue / msPerWeek))
        newStatus = "overdue"
      } else {
        weeksOverdue = 0
        newStatus = "unpaid"
      }

      const newPenalty = weeksOverdue * penaltyPerWeek
      const hasChanged =
        inv.penaltyWeeks !== weeksOverdue ||
        inv.penaltyAmount !== newPenalty ||
        inv.status !== newStatus

      if (hasChanged) {
        const totalAmount = inv.baseAmount + newPenalty
        const mdrAmount = Math.ceil(totalAmount * (mdrPct / 100))
        
        // Jika nominal berubah karena kenaikan denda, reset URL DOKU lama agar menghasilkan QRIS nominal terbaru saat dibayar
        const shouldResetDoku = inv.penaltyAmount !== newPenalty && Boolean(inv.dokuOrderId)

        await db
          .update(invoices)
          .set({
            penaltyAmount: newPenalty,
            penaltyWeeks: weeksOverdue,
            mdrAmount,
            totalAmount,
            status: newStatus,
            ...(shouldResetDoku ? { dokuOrderId: null, dokuPaymentUrl: null } : {}),
            updatedAt: new Date(),
          })
          .where(eq(invoices.id, inv.id))

        updatedCount++
      }
    }

    return { updated: updatedCount }
  } catch (err) {
    console.error("[Penalty Calculation Error]:", err)
    return { updated: 0 }
  }
}
