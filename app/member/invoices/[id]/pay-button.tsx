"use client"

import { useState } from "react"
import { formatRupiah } from "@/lib/utils"

interface PayButtonProps {
  invoiceId: string
  amount: number
}

export function PayButton({ invoiceId, amount }: PayButtonProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handlePayQris() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch("/api/doku/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Gagal membuat order")
      // DOKU returns a payment URL
      if (data.paymentUrl) {
        if (window.self !== window.top) {
          window.open(data.paymentUrl, "_blank")
        } else {
          window.location.href = data.paymentUrl
        }
      } else {
        throw new Error("Tidak ada URL pembayaran")
      }
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="bg-destructive/10 border border-destructive/20 text-destructive text-sm rounded-lg p-3">
          {error}
        </div>
      )}
      <button
        onClick={handlePayQris}
        disabled={loading}
        className="w-full flex items-center justify-center gap-2.5 bg-primary text-primary-foreground font-semibold py-3.5 px-5 rounded-xl hover:bg-primary/90 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {loading ? (
          <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
          </svg>
        ) : (
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="3" width="7" height="7" rx="1"/>
            <rect x="14" y="3" width="7" height="7" rx="1"/>
            <rect x="3" y="14" width="7" height="7" rx="1"/>
            <path strokeLinecap="round" d="M14 14h.01M18 14h.01M14 18h.01M18 18h.01"/>
          </svg>
        )}
        {loading ? "Memproses..." : `Bayar via QRIS — ${formatRupiah(amount)}`}
      </button>
      <p className="text-xs text-muted-foreground text-center">
        Anda akan diarahkan ke halaman pembayaran DOKU
      </p>
    </div>
  )
}
