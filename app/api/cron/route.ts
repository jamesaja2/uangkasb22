import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { invoices, billingPeriods, members, settings } from "@/lib/db/schema"
import { eq, and, ne } from "drizzle-orm"
import { randomUUID } from "crypto"
import { setDate } from "date-fns"
import { sendInvoiceEmail } from "@/lib/email"
import { checkAndApplyPenalties } from "@/lib/penalty"
import { ensureDbInitialized } from "@/lib/db/init"

export async function GET(req: NextRequest) {
  // Verify cron secret
  const authHeader = req.headers.get("authorization")
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  await ensureDbInitialized()

  const now = new Date()
  const cfg = await db.select().from(settings).limit(1)
  const config = cfg[0]

  let penalties = 0
  let reminders = 0
  let reminderErrors: string[] = []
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

  // 2. Apply penalties for all unpaid & overdue invoices using shared penalty logic
  const penaltyResult = await checkAndApplyPenalties()
  penalties = penaltyResult.updated

  // 3. Send reminder emails for all unpaid & overdue invoices via SMTP
  if (process.env.SMTP_HOST) {
    const unpaidRows = await db
      .select({ invoice: invoices, period: billingPeriods })
      .from(invoices)
      .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
      .where(ne(invoices.status, "paid"))

    for (const { invoice: inv, period } of unpaidRows) {
      const effectiveDueDate = inv.dueDate
        ? new Date(inv.dueDate)
        : period?.dueDate
          ? new Date(period.dueDate)
          : null
      if (!effectiveDueDate) continue

      // Only send if not sent within the last 7 days
      if (inv.reminderSentAt) {
        const lastSent = new Date(inv.reminderSentAt)
        const daysDiff = (now.getTime() - lastSent.getTime()) / (1000 * 60 * 60 * 24)
        if (daysDiff < 7) continue // remind weekly
      }

      try {
        const res = await sendInvoiceEmail({
          to: inv.memberEmail,
          orgName: config?.organizationName ?? "KasKu Arisan",
          month: period?.month,
          year: period?.year,
          title: inv.title,
          baseAmount: inv.baseAmount,
          penaltyAmount: inv.penaltyAmount,
          totalAmount: inv.baseAmount + inv.penaltyAmount,
          dueDate: effectiveDueDate,
          invoiceId: inv.id,
          status: inv.status,
        })
        if (res.success) {
          await db.update(invoices).set({ reminderSentAt: now }).where(eq(invoices.id, inv.id))
          reminders++
        } else {
          const msg = `${inv.memberEmail}: ${res.error || "Unknown SMTP error"}`
          console.error("[Cron] Reminder email failed:", msg)
          reminderErrors.push(msg)
        }
      } catch (e: any) {
        const msg = `${inv.memberEmail}: ${e?.message || String(e)}`
        console.error("[Cron] Reminder email exception:", msg)
        reminderErrors.push(msg)
      }
    }
  } else {
    console.warn("[Cron] SMTP_HOST is not configured; skipping automatic reminder emails.")
  }

  return NextResponse.json({
    ok: true,
    penalties,
    reminders,
    newPeriod,
    smtpConfigured: Boolean(process.env.SMTP_HOST),
    ...(reminderErrors.length > 0 ? { reminderErrors } : {}),
  })
}
