import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { db } from "@/lib/db"
import { members } from "@/lib/db/schema"
import { eq } from "drizzle-orm"
import SignInClient from "./sign-in-client"

export default async function SignInPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (session?.user) {
    const [member] = await db
      .select()
      .from(members)
      .where(eq(members.email, session.user.email))
      .limit(1)
    if (member?.isAdmin) redirect("/admin")
    else if (member?.isActive) redirect("/member")
    else redirect("/unauthorized")
  }
  return <SignInClient />
}
