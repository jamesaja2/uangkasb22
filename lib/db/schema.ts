import { pgTable, text, boolean, timestamp, integer, numeric, unique } from "drizzle-orm/pg-core"

// Better Auth required tables
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("emailVerified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expiresAt").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
})

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("accountId").notNull(),
  providerId: text("providerId").notNull(),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: timestamp("accessTokenExpiresAt"),
  refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

// App tables
export const members = pgTable("members", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  phone: text("phone"),
  address: text("address"),
  isAdmin: boolean("isAdmin").notNull().default(false),
  isActive: boolean("isActive").notNull().default(true),
  addedBy: text("addedBy"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

export const settings = pgTable("settings", {
  id: text("id").primaryKey(),
  monthlyAmount: integer("monthlyAmount").notNull().default(40000),
  dueDayOfMonth: integer("dueDayOfMonth").notNull().default(10),
  penaltyPerWeek: integer("penaltyPerWeek").notNull().default(5000),
  mdrPercent: numeric("mdrPercent", { precision: 5, scale: 2 }).notNull().default("0.70"),
  organizationName: text("organizationName").notNull().default("KasKu Arisan"),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

export const billingPeriods = pgTable("billing_periods", {
  id: text("id").primaryKey(),
  month: integer("month").notNull(),
  year: integer("year").notNull(),
  dueDate: timestamp("dueDate").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
}, (t) => ({
  unq: unique().on(t.month, t.year),
}))

export const invoices = pgTable("invoices", {
  id: text("id").primaryKey(),
  memberEmail: text("memberEmail").notNull(),
  billingPeriodId: text("billingPeriodId").notNull(),
  title: text("title"),
  dueDate: timestamp("dueDate"),
  isCustom: boolean("isCustom").notNull().default(false),
  baseAmount: integer("baseAmount").notNull().default(40000),
  penaltyAmount: integer("penaltyAmount").notNull().default(0),
  mdrAmount: integer("mdrAmount").notNull().default(0),
  totalAmount: integer("totalAmount").notNull().default(40000),
  status: text("status").notNull().default("unpaid"), // unpaid | paid | overdue
  paymentMethod: text("paymentMethod"), // cash | qris
  paidAt: timestamp("paidAt"),
  paidBy: text("paidBy"),
  dokuOrderId: text("dokuOrderId"),
  dokuPaymentUrl: text("dokuPaymentUrl"),
  notes: text("notes"),
  penaltyWeeks: integer("penaltyWeeks").notNull().default(0),
  reminderSentAt: timestamp("reminderSentAt"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

export const paymentLogs = pgTable("payment_logs", {
  id: text("id").primaryKey(),
  invoiceId: text("invoiceId").notNull(),
  memberEmail: text("memberEmail").notNull(),
  amount: integer("amount").notNull(),
  method: text("method").notNull(),
  status: text("status").notNull(),
  note: text("note"),
  createdBy: text("createdBy"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
})

export const expenses = pgTable("expenses", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  category: text("category").notNull(),
  amount: integer("amount").notNull(),
  date: timestamp("date").notNull(),
  wallet: text("wallet").notNull().default("cash"), // cash | qris
  description: text("description"),
  createdBy: text("createdBy").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

export const otherIncomes = pgTable("other_incomes", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  category: text("category").notNull(),
  amount: integer("amount").notNull(),
  date: timestamp("date").notNull(),
  wallet: text("wallet").notNull().default("cash"), // cash | qris
  description: text("description"),
  createdBy: text("createdBy").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

export const walletTransfers = pgTable("wallet_transfers", {
  id: text("id").primaryKey(),
  fromWallet: text("fromWallet").notNull(), // cash | qris
  toWallet: text("toWallet").notNull(), // cash | qris
  amount: integer("amount").notNull(),
  date: timestamp("date").notNull(),
  notes: text("notes"),
  transferredBy: text("transferredBy").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
})

export const webhookLogs = pgTable("webhook_logs", {
  id: text("id").primaryKey(),
  provider: text("provider").notNull().default("doku"),
  event: text("event"),
  orderId: text("orderId"),
  status: text("status").notNull(), // SUCCESS | FAILED | PENDING
  payload: text("payload"),
  headers: text("headers"),
  responseStatus: integer("responseStatus"),
  errorMessage: text("errorMessage"),
  ipAddress: text("ipAddress"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
})

export type Member = typeof members.$inferSelect
export type NewMember = typeof members.$inferInsert
export type Settings = typeof settings.$inferSelect
export type BillingPeriod = typeof billingPeriods.$inferSelect
export type Invoice = typeof invoices.$inferSelect
export type PaymentLog = typeof paymentLogs.$inferSelect
export type Expense = typeof expenses.$inferSelect
export type NewExpense = typeof expenses.$inferInsert
export type OtherIncome = typeof otherIncomes.$inferSelect
export type NewOtherIncome = typeof otherIncomes.$inferInsert
export type WalletTransfer = typeof walletTransfers.$inferSelect
export type NewWalletTransfer = typeof walletTransfers.$inferInsert
export type WebhookLog = typeof webhookLogs.$inferSelect
export type NewWebhookLog = typeof webhookLogs.$inferInsert


