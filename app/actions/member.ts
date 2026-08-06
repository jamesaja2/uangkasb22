"use server"

import { db } from "@/lib/db"
import { invoices, billingPeriods, settings } from "@/lib/db/schema"
import { eq, desc, and } from "drizzle-orm"
import { requireMember } from "./auth"
import { revalidatePath } from "next/cache"
import { checkAndApplyPenalties } from "@/lib/penalty"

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
