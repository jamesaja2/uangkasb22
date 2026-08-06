"use server"

import { auth } from "@/lib/auth"
import { db } from "@/lib/db"
import { members } from "@/lib/db/schema"
import { eq } from "drizzle-orm"
import { headers } from "next/headers"

export async function getSession() {
  return auth.api.getSession({ headers: await headers() })
}

export async function getCurrentMember() {
  const session = await getSession()
  if (!session?.user) return null

  const [member] = await db
    .select()
    .from(members)
    .where(eq(members.email, session.user.email))
    .limit(1)

  return member ?? null
}

export async function requireAdmin() {
  const session = await getSession()
  if (!session?.user) throw new Error("Unauthorized")

  const [member] = await db
    .select()
    .from(members)
    .where(eq(members.email, session.user.email))
    .limit(1)

  if (!member?.isAdmin) throw new Error("Forbidden: Admin only")
  return { session, member }
}

export async function requireMember() {
  const session = await getSession()
  if (!session?.user) throw new Error("Unauthorized")

  const [member] = await db
    .select()
    .from(members)
    .where(eq(members.email, session.user.email))
    .limit(1)

  if (!member || !member.isActive) throw new Error("Forbidden: Not a member")
  return { session, member }
}
