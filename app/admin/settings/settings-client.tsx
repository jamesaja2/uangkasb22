"use client"

import { useState, useTransition } from "react"
import { updateSettings } from "@/app/actions/admin"
import { useRouter } from "next/navigation"
import type { Settings } from "@/lib/db/schema"
import { calculateQrisMdr } from "@/lib/utils"

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n)
}

export default function SettingsClient({ initialSettings }: { initialSettings: Settings | undefined }) {
  const s = initialSettings
  const [form, setForm] = useState({
    organizationName: s?.organizationName ?? "KasKu Arisan",
    monthlyAmount: String(s?.monthlyAmount ?? 40000),
    dueDayOfMonth: String(s?.dueDayOfMonth ?? 10),
    penaltyPerWeek: String(s?.penaltyPerWeek ?? 5000),
    mdrPercent: String(s?.mdrPercent ?? "0.70"),
  })
  const [isPending, startTransition] = useTransition()
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }))
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      try {
        await updateSettings({
          organizationName: form.organizationName,
          monthlyAmount: Number(form.monthlyAmount),
          dueDayOfMonth: Number(form.dueDayOfMonth),
          penaltyPerWeek: Number(form.penaltyPerWeek),
          mdrPercent: form.mdrPercent,
        })
        setSaved(true)
        setTimeout(() => setSaved(false), 3000)
        router.refresh()
      } catch (e: any) {
        setError(e.message)
      }
    })
  }

  const monthlyAmt = Number(form.monthlyAmount) || 0
  const mdr = Number(form.mdrPercent) || 0
  const { mdrAmount, grossAmount } = calculateQrisMdr(monthlyAmt, mdr)

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">Pengaturan</h1>
        <p className="text-muted-foreground text-sm mt-1">Konfigurasi sistem kas dan iuran</p>
      </div>

      {error && (
        <div className="bg-destructive/10 border border-destructive/20 text-destructive text-sm rounded-xl p-4">{error}</div>
      )}
      {saved && (
        <div className="bg-green-50 border border-green-200 text-green-700 text-sm rounded-xl p-4 flex items-center gap-2">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/>
          </svg>
          Pengaturan berhasil disimpan.
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Org */}
        <div className="bg-card rounded-2xl border border-border p-6">
          <h2 className="font-heading font-semibold text-foreground mb-5">Informasi Organisasi</h2>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">Nama Organisasi</label>
            <input name="organizationName" type="text" required value={form.organizationName} onChange={handleChange}
              className="w-full border border-input rounded-lg px-3 py-2.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
          </div>
        </div>

        {/* Iuran */}
        <div className="bg-card rounded-2xl border border-border p-6">
          <h2 className="font-heading font-semibold text-foreground mb-5">Pengaturan Iuran</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">Iuran per Bulan (Rp)</label>
              <input name="monthlyAmount" type="number" required min={1000} value={form.monthlyAmount} onChange={handleChange}
                className="w-full border border-input rounded-lg px-3 py-2.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
              <p className="text-xs text-muted-foreground mt-1">{formatRupiah(Number(form.monthlyAmount) || 0)}</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">Tanggal Jatuh Tempo</label>
              <input name="dueDayOfMonth" type="number" required min={1} max={28} value={form.dueDayOfMonth} onChange={handleChange}
                className="w-full border border-input rounded-lg px-3 py-2.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
              <p className="text-xs text-muted-foreground mt-1">Tanggal ke-{form.dueDayOfMonth} setiap bulan</p>
            </div>
          </div>
        </div>

        {/* Denda */}
        <div className="bg-card rounded-2xl border border-border p-6">
          <h2 className="font-heading font-semibold text-foreground mb-5">Pengaturan Denda</h2>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">Denda per Minggu (Rp)</label>
            <input name="penaltyPerWeek" type="number" required min={0} value={form.penaltyPerWeek} onChange={handleChange}
              className="w-full border border-input rounded-lg px-3 py-2.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
            <p className="text-xs text-muted-foreground mt-1">
              Denda dihitung per minggu setelah jatuh tempo. Saat ini: {formatRupiah(Number(form.penaltyPerWeek) || 0)}/minggu
            </p>
          </div>
        </div>

        {/* MDR */}
        <div className="bg-card rounded-2xl border border-border p-6">
          <h2 className="font-heading font-semibold text-foreground mb-1">Biaya MDR QRIS</h2>
          <p className="text-xs text-muted-foreground mb-5">MDR dibebankan ke anggota saat bayar via QRIS</p>
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">MDR (%)</label>
            <input name="mdrPercent" type="number" required min={0} max={5} step={0.01} value={form.mdrPercent} onChange={handleChange}
              className="w-full border border-input rounded-lg px-3 py-2.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
            <p className="text-xs text-muted-foreground mt-1">
              Contoh: iuran {formatRupiah(monthlyAmt)} + MDR {mdr}% = tambahan {formatRupiah(mdrAmount)} &rarr; total bayar QRIS {formatRupiah(grossAmount)}
            </p>
          </div>
        </div>

        <button type="submit" disabled={isPending}
          className="w-full bg-primary text-primary-foreground font-semibold py-3 rounded-xl hover:opacity-90 transition-opacity disabled:opacity-60">
          {isPending ? "Menyimpan..." : "Simpan Pengaturan"}
        </button>
      </form>
    </div>
  )
}
