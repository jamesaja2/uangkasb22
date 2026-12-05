"use server"

import { db, pool } from "@/lib/db"
import { 
  members, settings, billingPeriods, invoices, paymentLogs, expenses, otherIncomes, 
  walletTransfers, webhookLogs 
} from "@/lib/db/schema"
import { eq, and, desc, ne } from "drizzle-orm"
import { checkAndApplyPenalties } from "@/lib/penalty"
import { ensureDbInitialized } from "@/lib/db/init"
import { requireAdmin } from "./auth"
import { revalidatePath } from "next/cache"
import { randomUUID } from "crypto"
import { addDays, setDate, startOfMonth } from "date-fns"
import { sendInvoiceEmail, sendPaymentSuccessEmail } from "@/lib/email"

async function ensureExpensesTable() {
  await ensureDbInitialized()
}
async function ensureOtherIncomesTable() {
  await ensureDbInitialized()
}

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
  await ensureDbInitialized()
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
    .orderBy(desc(billingPeriods.year), desc(billingPeriods.month), desc(invoices.createdAt))

  return rows
}

export async function markAsPaidManual(
  invoiceId: string,
  options?: {
    method?: "cash" | "qris"
    waivePenalty?: boolean
    note?: string
  }
) {
  const { session } = await requireAdmin()
  await ensureDbInitialized()

  const [inv] = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1)
  if (!inv) throw new Error("Invoice tidak ditemukan")
  if (inv.status === "paid") throw new Error("Invoice sudah lunas")

  const method: "cash" | "qris" = options?.method === "qris" ? "qris" : "cash"
  const waivePenalty = Boolean(options?.waivePenalty)
  const finalPenalty = waivePenalty ? 0 : inv.penaltyAmount
  const finalPenaltyWeeks = waivePenalty ? 0 : inv.penaltyWeeks
  const finalAmount = inv.baseAmount + finalPenalty
  const defaultNote = method === "qris" ? "Dibayar via QRIS (manual admin)" : "Dibayar tunai"
  const finalNote = options?.note?.trim()
    ? (waivePenalty ? `${options.note.trim()} (Tanpa Denda)` : options.note.trim())
    : (waivePenalty ? `${defaultNote} (Tanpa Denda)` : defaultNote)

  await db.update(invoices).set({
    status: "paid",
    paymentMethod: method,
    penaltyAmount: finalPenalty,
    penaltyWeeks: finalPenaltyWeeks,
    totalAmount: finalAmount,
    mdrAmount: 0,
    paidAt: new Date(),
    paidBy: session.user.email,
    notes: finalNote,
    updatedAt: new Date(),
  }).where(eq(invoices.id, invoiceId))

  await db.insert(paymentLogs).values({
    id: randomUUID(),
    invoiceId,
    memberEmail: inv.memberEmail,
    amount: finalAmount,
    method,
    status: "paid",
    note: finalNote,
    createdBy: session.user.email,
  })

  const [period] = inv.billingPeriodId && inv.billingPeriodId !== "custom"
    ? await db.select().from(billingPeriods).where(eq(billingPeriods.id, inv.billingPeriodId)).limit(1)
    : [undefined]
  const cfg = await getSettings()
  await sendPaymentSuccessEmail({
    to: inv.memberEmail,
    orgName: cfg?.organizationName ?? "KasKu Arisan",
    month: period?.month,
    year: period?.year,
    title: inv.title,
    amount: finalAmount,
    method: method === "qris" ? "QRIS (Manual Admin)" : "Cash (Tunai)",
    paidAt: new Date(),
    invoiceId,
  })

  revalidatePath("/admin/invoices")
  revalidatePath("/admin/wallets")
  revalidatePath("/admin")
  revalidatePath("/", "layout")
}

export async function markAsPaidCash(invoiceId: string, note?: string) {
  return markAsPaidManual(invoiceId, { method: "cash", waivePenalty: false, note })
}

export async function createCustomInvoices(data: {
  title: string
  amount: number
  dueDate: string
  memberEmails: string[]
  notes?: string
}) {
  await requireAdmin()
  await ensureDbInitialized()

  const title = data.title.trim()
  if (!title) throw new Error("Judul tagihan khusus wajib diisi")

  const amount = Math.round(Number(data.amount))
  if (isNaN(amount) || amount <= 0) throw new Error("Nominal tagihan harus lebih besar dari 0")

  if (!data.dueDate) throw new Error("Tanggal jatuh tempo wajib diisi")
  const dueDate = new Date(data.dueDate)
  if (isNaN(dueDate.getTime())) throw new Error("Format tanggal jatuh tempo tidak valid")

  const uniqueEmails = Array.from(new Set(data.memberEmails.map((e) => e.trim().toLowerCase()).filter(Boolean)))
  if (uniqueEmails.length === 0) throw new Error("Pilih minimal satu anggota")

  const createdIds: string[] = []
  for (const email of uniqueEmails) {
    const id = randomUUID()
    await db.insert(invoices).values({
      id,
      memberEmail: email,
      billingPeriodId: "custom",
      title,
      dueDate,
      isCustom: true,
      baseAmount: amount,
      penaltyAmount: 0,
      mdrAmount: 0,
      totalAmount: amount,
      status: "unpaid",
      penaltyWeeks: 0,
      notes: data.notes?.trim() || null,
    })
    createdIds.push(id)
  }

  revalidatePath("/admin/invoices")
  revalidatePath("/admin")
  revalidatePath("/member/invoices")
  revalidatePath("/", "layout")

  return { created: createdIds.length, ids: createdIds }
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
    const effectiveDueDate = inv.dueDate
      ? new Date(inv.dueDate)
      : period?.dueDate
        ? new Date(period.dueDate)
        : null
    if (!effectiveDueDate) continue
    const res = await sendInvoiceEmail({
      to: inv.memberEmail,
      orgName: cfg?.organizationName ?? "KasKu Arisan",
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
  wallet?: "cash" | "qris"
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
      wallet: data.wallet || "cash",
      description: data.description,
      createdBy: session.user.email,
    })
    .returning()

  revalidatePath("/admin/expenses")
  revalidatePath("/admin/wallets")
  revalidatePath("/admin")
  revalidatePath("/", "layout")
  return exp
}

export async function deleteExpense(id: string) {
  await requireAdmin()
  await ensureExpensesTable()
  await db.delete(expenses).where(eq(expenses.id, id))
  revalidatePath("/admin/expenses")
  revalidatePath("/admin/wallets")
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
  wallet?: "cash" | "qris"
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
      wallet: data.wallet || "cash",
      description: data.description,
      createdBy: session.user.email,
    })
    .returning()

  revalidatePath("/admin/incomes")
  revalidatePath("/admin/wallets")
  revalidatePath("/admin")
  revalidatePath("/", "layout")
  return inc
}

export async function deleteOtherIncome(id: string) {
  await requireAdmin()
  await ensureOtherIncomesTable()
  await db.delete(otherIncomes).where(eq(otherIncomes.id, id))
  revalidatePath("/admin/incomes")
  revalidatePath("/admin/wallets")
  revalidatePath("/admin")
  revalidatePath("/", "layout")
}

// ─── Wallets & Transfers (Dompet QRIS & Cash) ─────────────────────────────────

export async function getWalletsSummary() {
  await requireAdmin()
  await ensureDbInitialized()

  const allInvoices = await db.select().from(invoices)
  const allExpenses = await db.select().from(expenses)
  const allOtherIncomes = await db.select().from(otherIncomes)
  const allTransfers = await db.select().from(walletTransfers).orderBy(desc(walletTransfers.date), desc(walletTransfers.createdAt))
  const allMembers = await db.select().from(members)
  const allPeriods = await db.select().from(billingPeriods)

  const memberMap = new Map(allMembers.map(m => [m.email.toLowerCase(), m.name || m.email]))
  const periodMap = new Map(allPeriods.map(p => [p.id, `${p.month}/${p.year}`]))

  const paidInvoices = allInvoices.filter((i) => i.status === "paid")

  // QRIS Inflows & Outflows
  const qrisInvoicesIncome = paidInvoices
    .filter((i) => i.paymentMethod === "qris")
    .reduce((sum, i) => sum + i.baseAmount + i.penaltyAmount, 0)

  const qrisOtherIncome = allOtherIncomes
    .filter((i) => (i.wallet || "cash") === "qris")
    .reduce((sum, i) => sum + i.amount, 0)

  const qrisExpenses = allExpenses
    .filter((e) => (e.wallet || "cash") === "qris")
    .reduce((sum, e) => sum + e.amount, 0)

  // Cash Inflows & Outflows
  const cashInvoicesIncome = paidInvoices
    .filter((i) => (i.paymentMethod || "cash") === "cash")
    .reduce((sum, i) => sum + i.baseAmount + i.penaltyAmount, 0)

  const cashOtherIncome = allOtherIncomes
    .filter((i) => (i.wallet || "cash") === "cash")
    .reduce((sum, i) => sum + i.amount, 0)

  const cashExpenses = allExpenses
    .filter((e) => (e.wallet || "cash") === "cash")
    .reduce((sum, e) => sum + e.amount, 0)

  // Transfers
  const transferQrisToCash = allTransfers
    .filter((t) => t.fromWallet === "qris" && t.toWallet === "cash")
    .reduce((sum, t) => sum + t.amount, 0)

  const transferCashToQris = allTransfers
    .filter((t) => t.fromWallet === "cash" && t.toWallet === "qris")
    .reduce((sum, t) => sum + t.amount, 0)

  // Net Balances
  const qrisBalance = (qrisInvoicesIncome + qrisOtherIncome - qrisExpenses) - transferQrisToCash + transferCashToQris
  const cashBalance = (cashInvoicesIncome + cashOtherIncome - cashExpenses) - transferCashToQris + transferQrisToCash
  const totalBalance = qrisBalance + cashBalance

  // Assemble Detailed Ledger
  const ledger: {
    id: string
    date: Date | string
    wallet: "cash" | "qris"
    category: string
    title: string
    description?: string | null
    type: "IN" | "OUT"
    amount: number
    sourceType: "invoice" | "other_income" | "expense" | "transfer"
    person?: string | null
  }[] = []

  // 1. Tagihan Siswa
  for (const inv of paidInvoices) {
    const student = memberMap.get(inv.memberEmail.toLowerCase()) || inv.memberEmail
    const periodStr = periodMap.get(inv.billingPeriodId) || ""
    ledger.push({
      id: `inv-${inv.id}`,
      date: inv.paidAt || inv.createdAt,
      wallet: inv.paymentMethod === "qris" ? "qris" : "cash",
      category: inv.isCustom ? "Tagihan Khusus" : "Iuran Siswa",
      title: inv.title ? inv.title : `Iuran Bulan ${periodStr}`,
      description: `Siswa: ${student}${inv.penaltyAmount > 0 ? ` (Denda: Rp ${inv.penaltyAmount.toLocaleString('id-ID')})` : ''}`,
      type: "IN",
      amount: inv.baseAmount + inv.penaltyAmount,
      sourceType: "invoice",
      person: student,
    })
  }

  // 2. Pemasukan Lain
  for (const inc of allOtherIncomes) {
    ledger.push({
      id: `inc-${inc.id}`,
      date: inc.date,
      wallet: (inc.wallet || "cash") as "cash" | "qris",
      category: inc.category || "Pemasukan Lain",
      title: inc.title,
      description: inc.description || "Pemasukan non-iuran",
      type: "IN",
      amount: inc.amount,
      sourceType: "other_income",
      person: inc.createdBy,
    })
  }

  // 3. Pengeluaran
  for (const exp of allExpenses) {
    ledger.push({
      id: `exp-${exp.id}`,
      date: exp.date,
      wallet: (exp.wallet || "cash") as "cash" | "qris",
      category: exp.category || "Pengeluaran",
      title: exp.title,
      description: exp.description || "Pengeluaran kas",
      type: "OUT",
      amount: exp.amount,
      sourceType: "expense",
      person: exp.createdBy,
    })
  }

  // 4. Mutasi Transfer
  for (const t of allTransfers) {
    ledger.push({
      id: `tr-out-${t.id}`,
      date: t.date,
      wallet: t.fromWallet as "cash" | "qris",
      category: "Mutasi Transfer",
      title: `Transfer Keluar ke ${t.toWallet === "qris" ? "QRIS" : "Kas Tunai"}`,
      description: t.notes || `Dipindahkan oleh ${t.transferredBy}`,
      type: "OUT",
      amount: t.amount,
      sourceType: "transfer",
      person: t.transferredBy,
    })
    ledger.push({
      id: `tr-in-${t.id}`,
      date: t.date,
      wallet: t.toWallet as "cash" | "qris",
      category: "Mutasi Transfer",
      title: `Transfer Masuk dari ${t.fromWallet === "qris" ? "QRIS" : "Kas Tunai"}`,
      description: t.notes || `Dipindahkan oleh ${t.transferredBy}`,
      type: "IN",
      amount: t.amount,
      sourceType: "transfer",
      person: t.transferredBy,
    })
  }

  ledger.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

  return {
    qris: {
      balance: qrisBalance,
      invoiceIncome: qrisInvoicesIncome,
      otherIncome: qrisOtherIncome,
      totalIncome: qrisInvoicesIncome + qrisOtherIncome,
      expenses: qrisExpenses,
      transfersOut: transferQrisToCash,
      transfersIn: transferCashToQris,
    },
    cash: {
      balance: cashBalance,
      invoiceIncome: cashInvoicesIncome,
      otherIncome: cashOtherIncome,
      totalIncome: cashInvoicesIncome + cashOtherIncome,
      expenses: cashExpenses,
      transfersOut: transferCashToQris,
      transfersIn: transferQrisToCash,
    },
    totalBalance,
    transfers: allTransfers,
    ledger,
  }
}

export async function createWalletTransfer(data: {
  fromWallet: "cash" | "qris"
  toWallet: "cash" | "qris"
  amount: number
  date: string
  notes?: string
}) {
  const { session } = await requireAdmin()
  await ensureDbInitialized()

  if (data.fromWallet === data.toWallet) {
    throw new Error("Dompet asal dan tujuan tidak boleh sama")
  }

  const amount = Number(data.amount)
  if (isNaN(amount) || amount <= 0) {
    throw new Error("Nominal transfer harus lebih besar dari 0")
  }

  // Validate balance
  const summary = await getWalletsSummary()
  const sourceBalance = data.fromWallet === "qris" ? summary.qris.balance : summary.cash.balance
  if (sourceBalance < amount) {
    const walletName = data.fromWallet === "qris" ? "QRIS" : "Tunai (Cash)"
    throw new Error(`Saldo dompet ${walletName} tidak mencukupi (Tersedia: Rp ${sourceBalance.toLocaleString("id-ID")})`)
  }

  const [transfer] = await db
    .insert(walletTransfers)
    .values({
      id: randomUUID(),
      fromWallet: data.fromWallet,
      toWallet: data.toWallet,
      amount,
      date: new Date(data.date),
      notes: data.notes || null,
      transferredBy: session.user.email,
    })
    .returning()

  revalidatePath("/admin/wallets")
  revalidatePath("/admin")
  revalidatePath("/member/kas")
  revalidatePath("/", "layout")
  return transfer
}

export async function getWalletTransfers() {
  await requireAdmin()
  await ensureDbInitialized()
  return db.select().from(walletTransfers).orderBy(desc(walletTransfers.date), desc(walletTransfers.createdAt))
}

// ─── Webhook Logs ─────────────────────────────────────────────────────────────

export async function getWebhookLogs(limit = 100) {
  await requireAdmin()
  await ensureDbInitialized()
  return db
    .select()
    .from(webhookLogs)
    .orderBy(desc(webhookLogs.createdAt))
    .limit(limit)
}

// ─── Member Detail With Invoices ──────────────────────────────────────────────

export async function getMemberDetailWithInvoices(memberId: string) {
  await requireAdmin()
  await ensureDbInitialized()

  const [member] = await db
    .select()
    .from(members)
    .where(eq(members.id, memberId))
    .limit(1)

  if (!member) return null

  // Ensure penalties are up-to-date for this member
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

  const totalInvoices = rows.length
  const paidCount = rows.filter((r) => r.invoice.status === "paid").length
  const unpaidCount = rows.filter((r) => r.invoice.status === "unpaid").length
  const overdueCount = rows.filter((r) => r.invoice.status === "overdue").length

  const totalPaidAmount = rows
    .filter((r) => r.invoice.status === "paid")
    .reduce((sum, r) => sum + r.invoice.baseAmount + r.invoice.penaltyAmount, 0)

  const totalUnpaidAmount = rows
    .filter((r) => r.invoice.status !== "paid")
    .reduce((sum, r) => sum + r.invoice.baseAmount + r.invoice.penaltyAmount, 0)

  const totalPenalties = rows.reduce((sum, r) => sum + r.invoice.penaltyAmount, 0)

  return {
    member,
    invoices: rows,
    stats: {
      totalInvoices,
      paidCount,
      unpaidCount,
      overdueCount,
      totalPaidAmount,
      totalUnpaidAmount,
      totalPenalties,
    },
  }
}

