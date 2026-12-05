"use server"

import { db } from "@/lib/db"
import { invoices, billingPeriods, settings, expenses, otherIncomes, walletTransfers } from "@/lib/db/schema"
import { eq, desc, and } from "drizzle-orm"
import { requireMember } from "./auth"
import { revalidatePath } from "next/cache"
import { checkAndApplyPenalties } from "@/lib/penalty"
import { ensureDbInitialized } from "@/lib/db/init"

export async function getMyInvoices() {
  const { member } = await requireMember()
  await ensureDbInitialized()
  await checkAndApplyPenalties(member.email)

  const rows = await db
    .select({
      invoice: invoices,
      period: billingPeriods,
    })
    .from(invoices)
    .leftJoin(billingPeriods, eq(invoices.billingPeriodId, billingPeriods.id))
    .where(eq(invoices.memberEmail, member.email))
    .orderBy(desc(billingPeriods.year), desc(billingPeriods.month), desc(invoices.createdAt))

  return rows
}

export async function getMyStats() {
  const { member } = await requireMember()
  await ensureDbInitialized()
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
  await ensureDbInitialized()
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
  await ensureDbInitialized()

  const allInvoices = await db.select().from(invoices)
  const allExpenses = await db.select().from(expenses).orderBy(desc(expenses.date))
  const allOtherIncomes = await db.select().from(otherIncomes).orderBy(desc(otherIncomes.date))
  const allTransfers = await db.select().from(walletTransfers)

  const paidInvoices = allInvoices.filter((i) => i.status === "paid")
  const totalInvoiceIncome = paidInvoices.reduce((sum, i) => sum + i.baseAmount + i.penaltyAmount, 0)
  const totalOtherIncome = allOtherIncomes.reduce((sum, i) => sum + i.amount, 0)
  const totalPemasukan = totalInvoiceIncome + totalOtherIncome
  const totalPengeluaran = allExpenses.reduce((sum, e) => sum + e.amount, 0)
  const saldoKas = totalPemasukan - totalPengeluaran

  // QRIS vs Cash Breakdown
  const qrisInflow = paidInvoices
    .filter((i) => i.paymentMethod === "qris")
    .reduce((sum, i) => sum + i.baseAmount + i.penaltyAmount, 0) +
    allOtherIncomes.filter((i) => (i.wallet || "cash") === "qris").reduce((sum, i) => sum + i.amount, 0)

  const qrisOutflow = allExpenses
    .filter((e) => (e.wallet || "cash") === "qris")
    .reduce((sum, e) => sum + e.amount, 0)

  const cashInflow = paidInvoices
    .filter((i) => (i.paymentMethod || "cash") === "cash")
    .reduce((sum, i) => sum + i.baseAmount + i.penaltyAmount, 0) +
    allOtherIncomes.filter((i) => (i.wallet || "cash") === "cash").reduce((sum, i) => sum + i.amount, 0)

  const cashOutflow = allExpenses
    .filter((e) => (e.wallet || "cash") === "cash")
    .reduce((sum, e) => sum + e.amount, 0)

  const transferQrisToCash = allTransfers
    .filter((t) => t.fromWallet === "qris" && t.toWallet === "cash")
    .reduce((sum, t) => sum + t.amount, 0)

  const transferCashToQris = allTransfers
    .filter((t) => t.fromWallet === "cash" && t.toWallet === "qris")
    .reduce((sum, t) => sum + t.amount, 0)

  const qrisBalance = qrisInflow - qrisOutflow - transferQrisToCash + transferCashToQris
  const cashBalance = cashInflow - cashOutflow - transferCashToQris + transferQrisToCash

  return {
    totalPemasukan,
    totalPengeluaran,
    saldoKas,
    qrisBalance,
    cashBalance,
    totalInvoiceIncome,
    totalOtherIncome,
    expenses: allExpenses,
    otherIncomes: allOtherIncomes,
  }
}

