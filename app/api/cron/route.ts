import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { invoices, billingPeriods, members, settings } from "@/lib/db/schema"
import { eq, and } from "drizzle-orm"
import { randomUUID } from "crypto"
import { setDate } from "date-fns"
import { sendInvoiceEmail } from "@/lib/email"

export async function GET(req: NextRequest) {
  // Verify cron secret
  const authHeader = req.headers.get("authorization")
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const now = new Date()
  const cfg = await db.select().from(settings).limit(1)
  const config = cfg[0]
  const penaltyPerWeek = config?.penaltyPerWeek ?? 5000
  const mdrPct = Number(config?.mdrPercent ?? 0.7)

  let penalties = 0
  let reminders = 0
  let newPeriod = false

  // 1. Auto-generate billing period on the 1st of each month
  const isFirstOfMonth = now.getDate() === 1
  if (isFirstOfMonth) {
    const month = now.getMonth() + 1
    const year = now.getFullYear()
    const dueDay = config?.dueDayOfMonth ?? 10
    const dueDate = setDate(new Date(year, month - 1, 1), dueDay)

    const existing = await db
      .select()
      .from(billingPeriods)
      .where(and(eq(billingPeriods.month, month), eq(billingPeriods.year, year)))
      .limit(1)

    if (existing.length === 0) {
      const [period] = await db
        .insert(billingPeriods)
        .values({ id: randomUUID(), month, year, dueDate })
        .returning()

      // Generate invoices for all active members
      const activeMembers = await db.select().from(members).where(eq(members.isActive, true))
      const baseAmount = config?.monthlyAmount ?? 40000

      for (const m of activeMembers) {
        await db.insert(invoices).values({
          id: randomUUID(),
          memberEmail: m.email,
          billingPeriodId: period.id,
          baseAmount,
          penaltyAmount: 0,
          mdrAmount: 0,
          totalAmount: baseAmount,
          status: "unpaid",
          penaltyWeeks: 0,
        })
      }
      newPeriod = true
    }
  }

  // 2. Apply penalties for overdue invoices
  const overdueRows = await db
    .select({ invoice: invoices, period: billingPeriods })
    .from(invoices)
    .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
    .where(eq(invoices.status, "unpaid"))

  for (const { invoice: inv, period } of overdueRows) {
    if (!period) continue
    const dueDate = new Date(period.dueDate)
    if (now <= dueDate) continue

    const msPerWeek = 7 * 24 * 60 * 60 * 1000
    const weeksOverdue = Math.floor((now.getTime() - dueDate.getTime()) / msPerWeek)
    if (weeksOverdue <= inv.penaltyWeeks) continue

    const newPenalty = weeksOverdue * penaltyPerWeek
    const baseTotal = inv.baseAmount + newPenalty
    const mdrAmount = Math.ceil(baseTotal * (mdrPct / 100))

    await db.update(invoices).set({
      penaltyAmount: newPenalty,
      penaltyWeeks: weeksOverdue,
      mdrAmount,
      totalAmount: baseTotal,
      status: "overdue",
      updatedAt: new Date(),
    }).where(eq(invoices.id, inv.id))
    penalties++
  }

  // 3. Send reminder emails for unpaid invoices (only if RESEND_API_KEY is set)
  if (process.env.RESEND_API_KEY) {
    const unpaidRows = await db
      .select({ invoice: invoices, period: billingPeriods })
      .from(invoices)
      .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
      .where(eq(invoices.status, "unpaid"))

    for (const { invoice: inv, period } of unpaidRows) {
      if (!period) continue
      // Only send if not sent today
      if (inv.reminderSentAt) {
        const lastSent = new Date(inv.reminderSentAt)
        const daysDiff = (now.getTime() - lastSent.getTime()) / (1000 * 60 * 60 * 24)
        if (daysDiff < 7) continue // remind weekly
      }

      try {
        await sendInvoiceEmail({
          to: inv.memberEmail,
          orgName: config?.organizationName ?? "KasKu Arisan",
          month: period.month,
          year: period.year,
          baseAmount: inv.baseAmount,
          penaltyAmount: inv.penaltyAmount,
          totalAmount: inv.totalAmount,
          dueDate: new Date(period.dueDate),
          invoiceId: inv.id,
          status: inv.status,
        })
        await db.update(invoices).set({ reminderSentAt: now }).where(eq(invoices.id, inv.id))
        reminders++
      } catch (e) {
        console.error("[v0] Reminder email failed:", e)
      }
    }
  }

  return NextResponse.json({ ok: true, penalties, reminders, newPeriod })
}
