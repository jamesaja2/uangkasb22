"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { formatRupiah } from "@/lib/utils"

interface PayButtonProps {
  invoiceId: string
  amount: number
  dokuOrderId?: string
  dokuPaymentUrl?: string
}

export function PayButton({ invoiceId, amount, dokuOrderId, dokuPaymentUrl }: PayButtonProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [statusLoading, setStatusLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [checkMsg, setCheckMsg] = useState<string | null>(null)
  const [isSuccess, setIsSuccess] = useState(false)

  // Otomatis cek status dari server DOKU ketika halaman ini dibuka (misal saat baru kembali dari halaman bayar DOKU)
  useEffect(() => {
    if (dokuOrderId && !isSuccess) {
      handleCheckStatus()
    }
  }, [dokuOrderId])

  async function handlePayQris(forceCreate = false) {
    setLoading(true)
    setError(null)
    setCheckMsg(null)
    try {
      const res = await fetch("/api/doku/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId, forceCreate, appUrl: window.location.origin }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Gagal membuat order")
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

  async function handleCheckStatus() {
    setStatusLoading(true)
    setError(null)
    setCheckMsg(null)
    try {
      const res = await fetch("/api/doku/check-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Gagal mengecek status pembayaran")

      if (data.status === "paid") {
        setIsSuccess(true)
        setCheckMsg("🎉 Pembayaran berhasil dikonfirmasi! Tagihan Anda telah Lunas.")
        router.refresh()
      } else {
        setCheckMsg(data.message || `Status transaksi saat ini: ${data.dokuStatus || "Belum Lunas"}`)
      }
    } catch (e: any) {
      setError(e.message)
    } finally {
      setStatusLoading(false)
    }
  }

  if (isSuccess) {
    return (
      <div className="bg-green-50 border border-green-200 text-green-800 text-sm rounded-xl p-4 font-medium text-center">
        🎉 Pembayaran QRIS berhasil diverifikasi! Memuat ulang halaman...
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="bg-destructive/10 border border-destructive/20 text-destructive text-sm rounded-lg p-3 font-medium">
          {error}
        </div>
      )}
      {checkMsg && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 text-sm rounded-lg p-3 flex items-center justify-between gap-2 font-medium">
          <span>{checkMsg}</span>
        </div>
      )}
      
      <button
        onClick={() => handlePayQris(false)}
        disabled={loading || statusLoading || isSuccess}
        className="w-full flex items-center justify-center gap-2.5 bg-primary text-primary-foreground font-semibold py-3.5 px-5 rounded-xl hover:bg-primary/90 transition-colors disabled:opacity-60 disabled:cursor-not-allowed shadow-sm"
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
        {loading ? "Memproses..." : dokuPaymentUrl ? `Lanjutkan Pembayaran QRIS — ${formatRupiah(amount)}` : `Bayar via QRIS — ${formatRupiah(amount)}`}
      </button>

      {dokuOrderId && (
        <button
          type="button"
          onClick={handleCheckStatus}
          disabled={statusLoading || loading || isSuccess}
          className="w-full flex items-center justify-center gap-2 bg-card text-foreground font-medium py-3 px-4 rounded-xl hover:bg-muted/60 border border-border transition-colors disabled:opacity-60 text-sm shadow-sm"
        >
          {statusLoading ? (
            <svg className="w-4 h-4 animate-spin text-muted-foreground" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
            </svg>
          ) : (
            <svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/>
            </svg>
          )}
          {statusLoading ? "Mengecek status pembayaran..." : "Cek Status Pembayaran QRIS"}
        </button>
      )}

      <div className="flex flex-col items-center gap-1.5 pt-1">
        <p className="text-xs text-muted-foreground text-center">
          Anda akan diarahkan ke halaman pembayaran QRIS (berlaku 5 menit). Setelah transfer, klik tombol Cek Status Pembayaran.
        </p>
        {dokuPaymentUrl && (
          <button
            type="button"
            onClick={() => handlePayQris(true)}
            disabled={loading || statusLoading || isSuccess}
            className="text-xs text-primary hover:underline font-medium disabled:opacity-50"
          >
            QRIS kedaluwarsa? Buat ulang tagihan QRIS baru
          </button>
        )}
      </div>
    </div>
  )
}
