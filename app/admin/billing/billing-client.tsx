"use client"

import { useState, useTransition, useEffect } from "react"
import { generateBillingPeriod } from "@/app/actions/admin"
import { useRouter } from "next/navigation"
import type { BillingPeriod } from "@/lib/db/schema"
import { format } from "date-fns"

const MONTHS_ID = [
  "Januari","Februari","Maret","April","Mei","Juni",
  "Juli","Agustus","September","Oktober","November","Desember",
]

export default function BillingClient({ initialPeriods }: { initialPeriods: BillingPeriod[] }) {
  const now = new Date()
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(now.getFullYear())
  const [dueDateStr, setDueDateStr] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-15`)
  const [isPending, startTransition] = useTransition()
  const [toast, setToast] = useState<string | null>(null)
  const router = useRouter()

  useEffect(() => {
    setDueDateStr(`${year}-${String(month).padStart(2, "0")}-15`)
  }, [month, year])

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 3500)
  }

  async function handleGenerate() {
    if (!confirm(`Generate tagihan untuk ${MONTHS_ID[month - 1]} ${year} dengan jatuh tempo ${dueDateStr}?`)) return
    startTransition(async () => {
      try {
        await generateBillingPeriod(month, year, dueDateStr)
        showToast(`Tagihan ${MONTHS_ID[month - 1]} ${year} berhasil di-generate!`)
        router.refresh()
      } catch (e: any) {
        showToast("Error: " + e.message)
      }
    })
  }

  const years = Array.from({ length: 5 }, (_, i) => now.getFullYear() - 1 + i)

  return (
    <div className="space-y-8">
      {toast && (
        <div className="fixed top-4 right-4 z-50 bg-foreground text-background px-4 py-3 rounded-xl shadow-lg text-sm font-medium max-w-sm">
          {toast}
        </div>
      )}

      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">Generate Tagihan</h1>
        <p className="text-muted-foreground text-sm mt-1">Buat tagihan iuran untuk semua anggota aktif</p>
      </div>

      {/* Generate card */}
      <div className="bg-card rounded-2xl border border-border p-6 max-w-lg">
        <h2 className="font-heading font-semibold text-foreground mb-5">Pilih Periode & Jatuh Tempo</h2>
        <div className="grid grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">Bulan</label>
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="w-full border border-input rounded-lg px-3 py-2.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {MONTHS_ID.map((m, i) => (
                <option key={i + 1} value={i + 1}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">Tahun</label>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="w-full border border-input rounded-lg px-3 py-2.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="mb-6">
          <label className="block text-sm font-medium text-foreground mb-1.5">
            Tanggal Jatuh Tempo <span className="text-destructive">*</span>
          </label>
          <input
            type="date"
            value={dueDateStr}
            onChange={(e) => setDueDateStr(e.target.value)}
            className="w-full border border-input rounded-lg px-3 py-2.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            required
          />
          <p className="text-xs text-muted-foreground mt-1">
            💡 Denda terhitung otomatis per kelipatan 1 minggu (7 hari) keterlambatan setelah tanggal di atas.
          </p>
        </div>

        <div className="bg-muted rounded-xl p-4 mb-6 text-sm text-muted-foreground space-y-1">
          <p>Sistem akan membuat tagihan untuk <strong className="text-foreground">semua anggota aktif</strong> pada periode yang dipilih.</p>
          <p>Jika tagihan untuk periode ini sudah ada, duplikat tidak akan dibuat dan tanggal jatuh tempo akan di-update.</p>
        </div>

        <button
          onClick={handleGenerate}
          disabled={isPending}
          className="w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground font-semibold py-3 rounded-xl hover:opacity-90 transition-opacity disabled:opacity-60"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/>
          </svg>
          {isPending ? "Memproses..." : `Generate Tagihan ${MONTHS_ID[month - 1]} ${year}`}
        </button>
      </div>

      {/* History */}
      <div>
        <h2 className="font-heading font-semibold text-foreground mb-4">Riwayat Periode</h2>
        <div className="bg-card rounded-2xl border border-border overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Periode</th>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Jatuh Tempo</th>
                  <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Dibuat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {initialPeriods.length === 0 && (
                  <tr><td colSpan={3} className="px-6 py-12 text-center text-muted-foreground">Belum ada periode tagihan.</td></tr>
                )}
                {initialPeriods.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-6 py-3 font-semibold text-foreground">{MONTHS_ID[(p.month ?? 1) - 1]} {p.year}</td>
                    <td className="px-6 py-3 text-muted-foreground">
                      {p.dueDate ? format(new Date(p.dueDate), "d MMMM yyyy") : "-"}
                    </td>
                    <td className="px-6 py-3 text-muted-foreground">
                      {p.createdAt ? format(new Date(p.createdAt), "d MMM yyyy") : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
