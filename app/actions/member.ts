"use server"

import { db, pool } from "@/lib/db"
import { invoices, billingPeriods, settings, expenses, otherIncomes } from "@/lib/db/schema"
import { eq, desc, and } from "drizzle-orm"
import { requireMember } from "./auth"
import { revalidatePath } from "next/cache"
import { checkAndApplyPenalties } from "@/lib/penalty"

let isMemberTablesChecked = false
async function ensureMemberTables() {
  if (isMemberTablesChecked) return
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
    isMemberTablesChecked = true
  } catch (e) {
    console.error("[v0] Failed ensuring tables for member:", e)
  }
}

export async function getMyInvoices() {
  const { member } = await requireMember()
  await checkAndApplyPenalties(member.email)

  const rows = await db
    .select({
      invoice: invoices,
      period: billingPeriods,
    })
    .from(invoices)
    .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
    .where(eq(invoices.memberEmail, member.email))
    .orderBy(desc(billingPeriods.year), desc(billingPeriods.month))

  return rows
}

export async function getMyStats() {
  const { member } = await requireMember()
  await checkAndApplyPenalties(member.email)

  const myInvoices = await db
    .select()
    .from(invoices)
    .where(eq(invoices.memberEmail, member.email))

  const paid = myInvoices.filter((i) => i.status === "paid").length
  const unpaid = myInvoices.filter((i) => i.status === "unpaid").length
  const overdue = myInvoices.filter((i) => i.status === "overdue").length
  const totalPaid = myInvoices
    .filter((i) => i.status === "paid")
    .reduce((sum, i) => sum + i.baseAmount + i.penaltyAmount, 0)
  const totalOutstanding = myInvoices
    .filter((i) => i.status !== "paid")
    .reduce((sum, i) => sum + i.baseAmount + i.penaltyAmount, 0)

  return { paid, unpaid, overdue, totalPaid, totalOutstanding, member }
}

export async function getMyInvoice(invoiceId: string) {
  const { member } = await requireMember()
  await checkAndApplyPenalties(member.email)

  const [row] = await db
    .select({
      invoice: invoices,
      period: billingPeriods,
    })
    .from(invoices)
    .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
    .where(and(eq(invoices.id, invoiceId), eq(invoices.memberEmail, member.email)))
    .limit(1)

  return row ?? null
}

export async function getMemberFinancialTransparency() {
  await requireMember()
  await ensureMemberTables()

  const allInvoices = await db.select().from(invoices)
  const allExpenses = await db.select().from(expenses).orderBy(desc(expenses.date))
  const allOtherIncomes = await db.select().from(otherIncomes).orderBy(desc(otherIncomes.date))

  const paidInvoices = allInvoices.filter((i) => i.status === "paid")
  const totalInvoiceIncome = paidInvoices.reduce((sum, i) => sum + i.baseAmount + i.penaltyAmount, 0)
  const totalOtherIncome = allOtherIncomes.reduce((sum, i) => sum + i.amount, 0)
  const totalPemasukan = totalInvoiceIncome + totalOtherIncome
  const totalPengeluaran = allExpenses.reduce((sum, e) => sum + e.amount, 0)
  const saldoKas = totalPemasukan - totalPengeluaran

  return {
    totalPemasukan,
    totalPengeluaran,
    saldoKas,
    totalInvoiceIncome,
    totalOtherIncome,
    expenses: allExpenses,
    otherIncomes: allOtherIncomes,
  }
}
