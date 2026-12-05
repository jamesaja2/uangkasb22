import { pool } from "./index"

let isInitialized = false

export async function ensureDbInitialized() {
  if (isInitialized) return
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS expenses (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        amount INTEGER NOT NULL,
        date TIMESTAMP NOT NULL,
        wallet TEXT NOT NULL DEFAULT 'cash',
        description TEXT,
        "createdBy" TEXT NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      ALTER TABLE expenses ADD COLUMN IF NOT EXISTS wallet TEXT NOT NULL DEFAULT 'cash';

      CREATE TABLE IF NOT EXISTS other_incomes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        amount INTEGER NOT NULL,
        date TIMESTAMP NOT NULL,
        wallet TEXT NOT NULL DEFAULT 'cash',
        description TEXT,
        "createdBy" TEXT NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      ALTER TABLE other_incomes ADD COLUMN IF NOT EXISTS wallet TEXT NOT NULL DEFAULT 'cash';

      CREATE TABLE IF NOT EXISTS wallet_transfers (
        id TEXT PRIMARY KEY,
        "fromWallet" TEXT NOT NULL,
        "toWallet" TEXT NOT NULL,
        amount INTEGER NOT NULL,
        date TIMESTAMP NOT NULL,
        notes TEXT,
        "transferredBy" TEXT NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS webhook_logs (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL DEFAULT 'doku',
        event TEXT,
        "orderId" TEXT,
        status TEXT NOT NULL,
        payload TEXT,
        headers TEXT,
        "responseStatus" INTEGER,
        "errorMessage" TEXT,
        "ipAddress" TEXT,
        "createdAt" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS title TEXT;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS "dueDate" TIMESTAMP;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS "isCustom" BOOLEAN NOT NULL DEFAULT FALSE;
    `)
    isInitialized = true
  } catch (e) {
    console.error("[DB Init] Error ensuring tables:", e)
  }
}
