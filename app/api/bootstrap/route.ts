import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { members, settings } from "@/lib/db/schema"
import { eq } from "drizzle-orm"
import { randomUUID } from "crypto"

// This route seeds the first admin and default settings on first boot.
// It is idempotent — running it multiple times does nothing extra.
export async function GET() {
  const initialAdminEmail = process.env.INITIAL_ADMIN_EMAIL
  let adminSeeded = false
  let settingsSeeded = false

  // 1. Seed initial admin
  if (initialAdminEmail) {
    const existing = await db
      .select()
      .from(members)
      .where(eq(members.email, initialAdminEmail.toLowerCase().trim()))
      .limit(1)

    if (existing.length === 0) {
      await db.insert(members).values({
        id: randomUUID(),
        email: initialAdminEmail.toLowerCase().trim(),
        name: "Admin",
        isAdmin: true,
        isActive: true,
        addedBy: "system",
      })
      adminSeeded = true
    }
  }

  // 2. Seed default settings
  const existingSettings = await db.select().from(settings).limit(1)
  if (existingSettings.length === 0) {
    await db.insert(settings).values({
      id: randomUUID(),
      monthlyAmount: 40000,
      dueDayOfMonth: 10,
      penaltyPerWeek: 5000,
      mdrPercent: "0.70",
      organizationName: "KasKu Arisan",
    })
    settingsSeeded = true
  }

  return NextResponse.json({ ok: true, adminSeeded, settingsSeeded })
}
