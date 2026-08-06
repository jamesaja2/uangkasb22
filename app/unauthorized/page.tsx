"use client"

import { authClient } from "@/lib/auth-client"
import { useRouter } from "next/navigation"

export default function UnauthorizedPage() {
  const router = useRouter()

  async function handleSignOut() {
    await authClient.signOut()
    router.push("/sign-in")
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md text-center">
        <div className="bg-card rounded-2xl border border-border shadow-sm p-10">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-destructive/10 mb-5">
            <svg className="w-8 h-8 text-destructive" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
            </svg>
          </div>
          <h1 className="font-heading text-2xl font-bold text-foreground mb-2">Akses Ditolak</h1>
          <p className="text-muted-foreground text-sm leading-relaxed mb-8">
            Email Anda belum terdaftar dalam sistem. Hubungi admin untuk mendaftarkan akun Anda.
          </p>
          <button
            onClick={handleSignOut}
            className="w-full bg-primary text-primary-foreground font-semibold py-3 px-5 rounded-xl hover:opacity-90 transition-opacity"
          >
            Keluar &amp; Coba Akun Lain
          </button>
        </div>
      </div>
    </main>
  )
}
