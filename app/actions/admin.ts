"use server"

import { db, pool } from "@/lib/db"
import { members, settings, billingPeriods, invoices, paymentLogs, expenses, otherIncomes } from "@/lib/db/schema"
import { eq, and, desc, ne } from "drizzle-orm"
import { checkAndApplyPenalties } from "@/lib/penalty"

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
let isOtherIncomesTableChecked = false
async function ensureOtherIncomesTable() {
  if (isOtherIncomesTableChecked) return
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS other_incomes (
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
    isOtherIncomesTableChecked = true
  } catch (e) {
    console.error("[v0] Failed ensuring other_incomes table:", e)
  }
}
import { requireAdmin } from "./auth"
import { revalidatePath } from "next/cache"
import { randomUUID } from "crypto"
import { addDays, setDate, startOfMonth } from "date-fns"
import { sendInvoiceEmail, sendPaymentSuccessEmail } from "@/lib/email"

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

export async function generateBillingPeriod(month: number, year: number, customDueDate?: string) {
  await requireAdmin()
  const cfg = await getSettings()
  const dueDay = cfg?.dueDayOfMonth ?? 10

  // Compute due date: use custom date if provided, otherwise fall back to settings due day
  const dueDate = customDueDate ? new Date(customDueDate) : setDate(new Date(year, month - 1, 1), dueDay)

  // Insert period or update existing
  let period: any
  const existing = await db
    .select()
    .from(billingPeriods)
    .where(and(eq(billingPeriods.month, month), eq(billingPeriods.year, year)))
    .limit(1)

  if (existing.length > 0) {
    period = existing[0]
    if (customDueDate) {
      await db.update(billingPeriods).set({ dueDate }).where(eq(billingPeriods.id, period.id))
      period.dueDate = dueDate
    }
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
  await checkAndApplyPenalties()
  const rows = await db.select().from(invoices).orderBy(desc(invoices.createdAt))

  return rows.filter((inv) => {
    if (filters?.status && inv.status !== filters.status) return false
    return true
  })
}

export async function getInvoicesWithPeriod() {
  await requireAdmin()
  await checkAndApplyPenalties()
  const rows = await db
    .select({
      invoice: invoices,
      period: billingPeriods,
      member: members,
    })
    .from(invoices)
    .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
    .leftJoin(members, eq(invoices.memberEmail, members.email))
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

  const [period] = await db.select().from(billingPeriods).where(eq(billingPeriods.id, inv.billingPeriodId)).limit(1)
  const cfg = await getSettings()
  await sendPaymentSuccessEmail({
    to: inv.memberEmail,
    orgName: cfg?.organizationName ?? "KasKu Arisan",
    month: period?.month,
    year: period?.year,
    amount: inv.baseAmount + inv.penaltyAmount,
    method: "Cash (Tunai)",
    paidAt: new Date(),
    invoiceId,
  })

  revalidatePath("/admin/invoices")
  revalidatePath("/admin")
  revalidatePath("/", "layout")
}

export async function applyPenalties() {
  await requireAdmin()
  const result = await checkAndApplyPenalties()
  revalidatePath("/admin/invoices")
  revalidatePath("/admin")
  return result
}

export async function sendReminderEmails(options?: string | { invoiceId?: string; billingPeriodId?: string }) {
  await requireAdmin()
  const cfg = await getSettings()

  const invoiceId = typeof options === "string" ? options : options?.invoiceId
  const billingPeriodId = typeof options === "object" ? options?.billingPeriodId : undefined

  let targetInvoices: any[]
  if (invoiceId) {
    const rows = await db
      .select({ invoice: invoices, period: billingPeriods })
      .from(invoices)
      .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
      .where(eq(invoices.id, invoiceId))
    targetInvoices = rows
  } else if (billingPeriodId && billingPeriodId !== "all") {
    targetInvoices = await db
      .select({ invoice: invoices, period: billingPeriods })
      .from(invoices)
      .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
      .where(and(ne(invoices.status, "paid"), eq(invoices.billingPeriodId, billingPeriodId)))
  } else {
    // Send to all unpaid/overdue (status non-paid) across all periods
    targetInvoices = await db
      .select({ invoice: invoices, period: billingPeriods })
      .from(invoices)
      .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
      .where(ne(invoices.status, "paid"))
  }

  if (targetInvoices.length === 0) {
    throw new Error("Tidak ada tagihan belum dibayar/terlambat pada periode yang dipilih.")
  }

  let sent = 0
  let lastError = ""
  for (const { invoice: inv, period } of targetInvoices) {
    if (!period) continue
    const res = await sendInvoiceEmail({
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
    if (res.success) {
      await db.update(invoices).set({ reminderSentAt: new Date() }).where(eq(invoices.id, inv.id))
      sent++
    } else {
      lastError = res.error || "Gagal mengirim ke server SMTP"
    }
  }

  if (sent === 0 && lastError) {
    throw new Error("Gagal mengirim email SMTP: " + lastError)
  }

  revalidatePath("/admin/invoices")
  return { sent, error: lastError }
}

export async function getAdminDashboardStats() {
  await requireAdmin()
  await ensureExpensesTable()
  await ensureOtherIncomesTable()
  await checkAndApplyPenalties()
  const allInvoices = await db.select().from(invoices)
  const allMembers = await db.select().from(members).where(eq(members.isActive, true))
  const allExpenses = await db.select().from(expenses)
  const allOtherIncomes = await db.select().from(otherIncomes)

  const paid = allInvoices.filter((i) => i.status === "paid")
  const unpaid = allInvoices.filter((i) => i.status === "unpaid")
  const overdue = allInvoices.filter((i) => i.status === "overdue")

  const totalInvoiceIncome = paid.reduce((sum, i) => sum + i.baseAmount + i.penaltyAmount, 0)
  const totalOtherIncome = allOtherIncomes.reduce((sum, i) => sum + i.amount, 0)
  const totalCollected = totalInvoiceIncome + totalOtherIncome
  const totalPending = [...unpaid, ...overdue].reduce((sum, i) => sum + i.baseAmount + i.penaltyAmount, 0)
  const totalExpenses = allExpenses.reduce((sum, e) => sum + e.amount, 0)
  const netBalance = totalCollected - totalExpenses

  return {
    totalMembers: allMembers.length,
    totalPaid: paid.length,
    totalUnpaid: unpaid.length,
    totalOverdue: overdue.length,
    totalCollected,
    totalInvoiceIncome,
    totalOtherIncome,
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

// ─── Other Incomes (Pemasukan Lainnya) ────────────────────────────────────────

export async function getOtherIncomes() {
  await requireAdmin()
  await ensureOtherIncomesTable()
  return db.select().from(otherIncomes).orderBy(desc(otherIncomes.date), desc(otherIncomes.createdAt))
}

export async function addOtherIncome(data: {
  title: string
  category: string
  amount: number
  date: string
  description?: string
}) {
  const { session } = await requireAdmin()
  await ensureOtherIncomesTable()

  const [inc] = await db
    .insert(otherIncomes)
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

  revalidatePath("/admin/incomes")
  revalidatePath("/admin")
  revalidatePath("/", "layout")
  return inc
}

export async function deleteOtherIncome(id: string) {
  await requireAdmin()
  await ensureOtherIncomesTable()
  await db.delete(otherIncomes).where(eq(otherIncomes.id, id))
  revalidatePath("/admin/incomes")
  revalidatePath("/admin")
  revalidatePath("/", "layout")
}
