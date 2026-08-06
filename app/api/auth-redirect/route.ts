import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { db } from "@/lib/db"
import { members, settings } from "@/lib/db/schema"
import { eq } from "drizzle-orm"
import { randomUUID } from "crypto"

// After Google OAuth callback, redirect to appropriate dashboard
export async function GET(req: NextRequest) {
  // Allow up to 2s for the session cookie to be written after OAuth
  let session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) {
    await new Promise((r) => setTimeout(r, 1000))
    session = await auth.api.getSession({ headers: await headers() })
  }
  if (!session?.user) return NextResponse.redirect(new URL("/sign-in", req.url))

  const email = session.user.email

  // Check if this is the initial admin (set via env var)
  const initialAdmin = process.env.INITIAL_ADMIN_EMAIL?.toLowerCase().trim()
  if (initialAdmin && email.toLowerCase() === initialAdmin) {
    const existing = await db.select().from(members).where(eq(members.email, email)).limit(1)
    if (existing.length === 0) {
      await db.insert(members).values({
        id: randomUUID(),
        email,
        name: session.user.name,
        isAdmin: true,
        isActive: true,
        addedBy: "system",
      })
      // Also ensure default settings exist
      const cfg = await db.select().from(settings).limit(1)
      if (cfg.length === 0) {
        await db.insert(settings).values({
          id: randomUUID(),
          monthlyAmount: 40000,
          dueDayOfMonth: 10,
          penaltyPerWeek: 5000,
          mdrPercent: "0.70",
          organizationName: "KasKu Arisan",
        })
      }
    }
  }

  const [member] = await db.select().from(members).where(eq(members.email, email)).limit(1)

  if (!member || !member.isActive) {
    return NextResponse.redirect(new URL("/unauthorized", req.url))
  }

  if (member.isAdmin) {
    return NextResponse.redirect(new URL("/admin", req.url))
  }

  return NextResponse.redirect(new URL("/member", req.url))
}
