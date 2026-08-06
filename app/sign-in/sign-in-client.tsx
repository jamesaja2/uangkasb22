"use client"

import { authClient } from "@/lib/auth-client"
import { useState } from "react"
import { useRouter } from "next/navigation"

export default function SignInClient() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  async function handleGoogleSignIn() {
    setLoading(true)
    setError(null)
    try {
      const callbackURL = `${window.location.origin}/api/auth-redirect`
      await authClient.signIn.social({
        provider: "google",
        callbackURL,
        fetchOptions: {
          onError: (ctx) => {
            setError("Gagal masuk dengan Google. Silakan coba lagi.")
            setLoading(false)
          },
        },
      })
    } catch (e: any) {
      setError("Gagal masuk dengan Google. Silakan coba lagi.")
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md">
        {/* Logo / Brand */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-white dark:bg-card border border-border shadow-md mb-4 p-2.5 overflow-hidden">
            <img src="/logo.png" alt="KasKu Logo" className="w-full h-full object-contain" />
          </div>
          <h1 className="font-heading text-3xl font-bold text-foreground tracking-tight">KasKu</h1>
          <p className="text-muted-foreground mt-1 text-sm">Sistem Kas Arisan &amp; Koperasi</p>
        </div>

        {/* Card */}
        <div className="bg-card rounded-2xl border border-border shadow-sm p-8">
          <h2 className="font-heading text-xl font-bold text-foreground mb-1">Selamat Datang</h2>
          <p className="text-muted-foreground text-sm mb-8 leading-relaxed">
            Masuk dengan akun Google yang telah didaftarkan oleh admin untuk mengakses sistem.
          </p>

          {error && (
            <div className="bg-destructive/10 border border-destructive/20 text-destructive text-sm rounded-lg p-3 mb-5">
              {error}
            </div>
          )}

          <button
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 bg-white border border-border hover:bg-secondary text-foreground font-semibold py-3 px-5 rounded-xl transition-colors duration-150 disabled:opacity-60 disabled:cursor-not-allowed shadow-sm"
          >
            {loading ? (
              <svg className="w-5 h-5 animate-spin text-muted-foreground" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="w-5 h-5" xmlns="http://www.w3.org/2000/svg">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
            )}
            {loading ? "Memproses..." : "Masuk dengan Google"}
          </button>

          <p className="text-xs text-muted-foreground text-center mt-6 leading-relaxed">
            Hanya akun yang telah didaftarkan oleh admin yang dapat mengakses sistem ini.
          </p>
        </div>
      </div>
    </main>
  )
}
