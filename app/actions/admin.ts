"use server"

import { db, pool } from "@/lib/db"
import { members, settings, billingPeriods, invoices, paymentLogs, expenses } from "@/lib/db/schema"
import { eq, and, desc } from "drizzle-orm"

let isExpensesTableChecked = false
async function ensureExpensesTable() {
  if (isExpensesTableChecked) return
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS expenses (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        amount INTEGER NOT NULL,
        date TIMESTAMP NOT NULL,
        description TEXT,
        "createdBy" TEXT NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `)
    isExpensesTableChecked = true
  } catch (e) {
    console.error("[v0] Failed ensuring expenses table:", e)
  }
}
import { requireAdmin } from "./auth"
import { revalidatePath } from "next/cache"
import { randomUUID } from "crypto"
import { addDays, setDate, startOfMonth } from "date-fns"
import { sendInvoiceEmail } from "@/lib/email"

// ─── Members ──────────────────────────────────────────────────────────────────

export async function getMembers() {
  await requireAdmin()
  return db.select().from(members).orderBy(desc(members.createdAt))
}

export async function addMember(data: {
  email: string
  name?: string
  phone?: string
  address?: string
  isAdmin?: boolean
}) {
  const { session } = await requireAdmin()

  const existing = await db.select().from(members).where(eq(members.email, data.email)).limit(1)
  if (existing.length > 0) throw new Error("Email sudah terdaftar")

  const [member] = await db
    .insert(members)
    .values({
      id: randomUUID(),
      email: data.email.toLowerCase().trim(),
      name: data.name,
      phone: data.phone,
      address: data.address,
      isAdmin: data.isAdmin ?? false,
      isActive: true,
      addedBy: session.user.email,
    })
    .returning()

  revalidatePath("/admin/members")
  revalidatePath("/", "layout")
  return member
}

export async function updateMember(
  id: string,
  data: { name?: string; phone?: string; address?: string; isAdmin?: boolean; isActive?: boolean }
) {
  await requireAdmin()
  await db.update(members).set({ ...data, updatedAt: new Date() }).where(eq(members.id, id))
  revalidatePath("/admin/members")
  revalidatePath("/", "layout")
}

export async function removeMember(id: string) {
  await requireAdmin()
  await db.update(members).set({ isActive: false, updatedAt: new Date() }).where(eq(members.id, id))
  revalidatePath("/admin/members")
  revalidatePath("/", "layout")
}

// ─── Settings ─────────────────────────────────────────────────────────────────

export async function getSettings() {
  const [row] = await db.select().from(settings).limit(1)
  return row
}

export async function updateSettings(data: {
  monthlyAmount?: number
  dueDayOfMonth?: number
  penaltyPerWeek?: number
  mdrPercent?: string
  organizationName?: string
}) {
  await requireAdmin()
  const [existing] = await db.select().from(settings).limit(1)
  if (existing) {
    await db.update(settings).set({ ...data, updatedAt: new Date() }).where(eq(settings.id, existing.id))
  } else {
    await db.insert(settings).values({ id: randomUUID(), ...data as any })
  }
  revalidatePath("/admin/settings")
  revalidatePath("/admin")
}

// ─── Billing Periods ──────────────────────────────────────────────────────────

export async function getBillingPeriods() {
  await requireAdmin()
  return db.select().from(billingPeriods).orderBy(desc(billingPeriods.year), desc(billingPeriods.month))
}

export async function generateBillingPeriod(month: number, year: number) {
  await requireAdmin()
  const cfg = await getSettings()
  const dueDay = cfg?.dueDayOfMonth ?? 10

  // Compute due date: that month's due day
  const dueDate = setDate(new Date(year, month - 1, 1), dueDay)

  // Insert period
  let period: any
  const existing = await db
    .select()
    .from(billingPeriods)
    .where(and(eq(billingPeriods.month, month), eq(billingPeriods.year, year)))
    .limit(1)

  if (existing.length > 0) {
    period = existing[0]
  } else {
    const [p] = await db
      .insert(billingPeriods)
      .values({ id: randomUUID(), month, year, dueDate })
      .returning()
    period = p
  }

  // Generate invoices for all active members
  const activeMembers = await db.select().from(members).where(eq(members.isActive, true))
  const baseAmount = cfg?.monthlyAmount ?? 40000

  for (const m of activeMembers) {
    const existing = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.memberEmail, m.email), eq(invoices.billingPeriodId, period.id)))
      .limit(1)
    if (existing.length > 0) continue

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

  revalidatePath("/admin")
  revalidatePath("/admin/invoices")
  return period
}

// ─── Invoices ─────────────────────────────────────────────────────────────────

export async function getAllInvoices(filters?: { status?: string; month?: number; year?: number }) {
  await requireAdmin()
  const rows = await db.select().from(invoices).orderBy(desc(invoices.createdAt))

  return rows.filter((inv) => {
    if (filters?.status && inv.status !== filters.status) return false
    return true
  })
}

export async function getInvoicesWithPeriod() {
  await requireAdmin()
  const rows = await db
    .select({
      invoice: invoices,
      period: billingPeriods,
    })
    .from(invoices)
    .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
    .orderBy(desc(invoices.createdAt))

  return rows
}

export async function markAsPaidCash(invoiceId: string, note?: string) {
  const { session } = await requireAdmin()

  const [inv] = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1)
  if (!inv) throw new Error("Invoice tidak ditemukan")
  if (inv.status === "paid") throw new Error("Invoice sudah lunas")

  await db.update(invoices).set({
    status: "paid",
    paymentMethod: "cash",
    paidAt: new Date(),
    paidBy: session.user.email,
    notes: note,
    updatedAt: new Date(),
  }).where(eq(invoices.id, invoiceId))

  await db.insert(paymentLogs).values({
    id: randomUUID(),
    invoiceId,
    memberEmail: inv.memberEmail,
    amount: inv.baseAmount + inv.penaltyAmount, // cash doesn't charge MDR
    method: "cash",
    status: "paid",
    note: note ?? "Dibayar tunai",
    createdBy: session.user.email,
  })

  revalidatePath("/admin/invoices")
  revalidatePath("/admin")
  revalidatePath("/", "layout")
}

export async function applyPenalties() {
  await requireAdmin()
  const cfg = await getSettings()
  const penaltyPerWeek = cfg?.penaltyPerWeek ?? 5000
  const now = new Date()

  // Get all overdue unpaid invoices
  const overdueInvoices = await db
    .select({ invoice: invoices, period: billingPeriods })
    .from(invoices)
    .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
    .where(eq(invoices.status, "unpaid"))

  let updated = 0
  for (const { invoice: inv, period } of overdueInvoices) {
    if (!period) continue
    const dueDate = new Date(period.dueDate)
    if (now <= dueDate) continue // not yet overdue

    // Calculate weeks overdue
    const msPerWeek = 7 * 24 * 60 * 60 * 1000
    const weeksOverdue = Math.floor((now.getTime() - dueDate.getTime()) / msPerWeek)
    if (weeksOverdue <= inv.penaltyWeeks) continue // already applied

    const newPenalty = weeksOverdue * penaltyPerWeek
    const mdrAmount = Math.ceil((inv.baseAmount + newPenalty) * (Number(cfg?.mdrPercent ?? 0.7) / 100))
    const totalAmount = inv.baseAmount + newPenalty

    await db.update(invoices).set({
      penaltyAmount: newPenalty,
      penaltyWeeks: weeksOverdue,
      mdrAmount,
      totalAmount,
      status: "overdue",
      updatedAt: new Date(),
    }).where(eq(invoices.id, inv.id))
    updated++
  }

  revalidatePath("/admin/invoices")
  return { updated }
}

export async function sendReminderEmails(invoiceId?: string) {
  await requireAdmin()
  const cfg = await getSettings()

  let targetInvoices: any[]
  if (invoiceId) {
    const rows = await db
      .select({ invoice: invoices, period: billingPeriods })
      .from(invoices)
      .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
      .where(eq(invoices.id, invoiceId))
    targetInvoices = rows
  } else {
    // Send to all unpaid/overdue
    targetInvoices = await db
      .select({ invoice: invoices, period: billingPeriods })
      .from(invoices)
      .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
      .where(eq(invoices.status, "unpaid"))
  }

  let sent = 0
  for (const { invoice: inv, period } of targetInvoices) {
    if (!period) continue
    try {
      await sendInvoiceEmail({
        to: inv.memberEmail,
        orgName: cfg?.organizationName ?? "KasKu Arisan",
        month: period.month,
        year: period.year,
        baseAmount: inv.baseAmount,
        penaltyAmount: inv.penaltyAmount,
        totalAmount: inv.totalAmount,
        dueDate: new Date(period.dueDate),
        invoiceId: inv.id,
        status: inv.status,
      })
      await db.update(invoices).set({ reminderSentAt: new Date() }).where(eq(invoices.id, inv.id))
      sent++
    } catch (e) {
      console.error("[v0] Email send failed:", e)
    }
  }

  revalidatePath("/admin/invoices")
  return { sent }
}

export async function getAdminDashboardStats() {
  await requireAdmin()
  await ensureExpensesTable()
  const allInvoices = await db.select().from(invoices)
  const allMembers = await db.select().from(members).where(eq(members.isActive, true))
  const allExpenses = await db.select().from(expenses)

  const paid = allInvoices.filter((i) => i.status === "paid")
  const unpaid = allInvoices.filter((i) => i.status === "unpaid")
  const overdue = allInvoices.filter((i) => i.status === "overdue")

  const totalCollected = paid.reduce((sum, i) => sum + i.baseAmount + i.penaltyAmount, 0)
  const totalPending = [...unpaid, ...overdue].reduce((sum, i) => sum + i.baseAmount + i.penaltyAmount, 0)
  const totalExpenses = allExpenses.reduce((sum, e) => sum + e.amount, 0)
  const netBalance = totalCollected - totalExpenses

  return {
    totalMembers: allMembers.length,
    totalPaid: paid.length,
    totalUnpaid: unpaid.length,
    totalOverdue: overdue.length,
    totalCollected,
    totalPending,
    totalExpenses,
    netBalance,
  }
}

export async function getPaymentLogs() {
  await requireAdmin()
  return db.select().from(paymentLogs).orderBy(desc(paymentLogs.createdAt)).limit(100)
}

// ─── Expenses (Pengeluaran) ───────────────────────────────────────────────────

export async function getExpenses() {
  await requireAdmin()
  await ensureExpensesTable()
  return db.select().from(expenses).orderBy(desc(expenses.date), desc(expenses.createdAt))
}

export async function addExpense(data: {
  title: string
  category: string
  amount: number
  date: string
  description?: string
}) {
  const { session } = await requireAdmin()
  await ensureExpensesTable()

  const [exp] = await db
    .insert(expenses)
    .values({
      id: randomUUID(),
      title: data.title,
      category: data.category,
      amount: Number(data.amount),
      date: new Date(data.date),
      description: data.description,
      createdBy: session.user.email,
    })
    .returning()

  revalidatePath("/admin/expenses")
  revalidatePath("/admin")
  revalidatePath("/", "layout")
  return exp
}

export async function deleteExpense(id: string) {
  await requireAdmin()
  await ensureExpensesTable()
  await db.delete(expenses).where(eq(expenses.id, id))
  revalidatePath("/admin/expenses")
  revalidatePath("/admin")
  revalidatePath("/", "layout")
}
