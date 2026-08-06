"use client"

import { useState } from "react"
import { format } from "date-fns"
import { id as localeId } from "date-fns/locale"
import type { Expense, OtherIncome } from "@/lib/db/schema"

function formatRupiah(n: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n)
}

interface FinancialData {
  totalPemasukan: number
  totalPengeluaran: number
  saldoKas: number
  totalInvoiceIncome: number
  totalOtherIncome: number
  expenses: Expense[]
  otherIncomes: OtherIncome[]
}

export default function KasClient({ data }: { data: FinancialData }) {
  const [activeTab, setActiveTab] = useState<"expenses" | "incomes">("expenses")

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">Transparansi Keuangan Kas</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Laporan saldo kas terkini, rincian pengeluaran operasional, dan rekapitulasi dana masuk
        </p>
      </div>

      {/* Financial Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Saldo Bersih */}
        <div className="bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-800 rounded-3xl p-6 text-white shadow-lg relative overflow-hidden flex flex-col justify-between">
          <div className="absolute top-0 right-0 -mr-8 -mt-8 w-40 h-40 rounded-full bg-white/10 blur-xl pointer-events-none" />
          <div>
            <span className="text-xs font-bold tracking-widest uppercase text-emerald-200">Saldo Kas Bersih Saat Ini</span>
            <p className="font-heading text-3xl font-extrabold mt-2 tracking-tight">{formatRupiah(data.saldoKas)}</p>
            <p className="text-xs text-emerald-100/90 mt-1">Total seluruh dana tersedia</p>
          </div>
          <div className="mt-4 pt-3 border-t border-white/20 text-xs flex items-center gap-1.5 text-emerald-100 font-medium">
            <svg className="w-4 h-4 text-emerald-300 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            Transparan & terverifikasi sistem
          </div>
        </div>

        {/* Total Pemasukan */}
        <div className="bg-card rounded-3xl border border-border p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Total Pemasukan</span>
              <span className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m0 0l-6-6m6 6l6-6" transform="rotate(180 12 12)" />
                </svg>
              </span>
            </div>
            <p className="font-heading text-2xl font-bold text-emerald-600 mt-2">{formatRupiah(data.totalPemasukan)}</p>
          </div>
          <div className="mt-4 pt-3 border-t border-border text-xs text-muted-foreground space-y-1">
            <div className="flex justify-between">
              <span>Iuran Anggota (Lunas):</span>
              <span className="font-semibold text-foreground">{formatRupiah(data.totalInvoiceIncome)}</span>
            </div>
            <div className="flex justify-between">
              <span>Pemasukan Lainnya:</span>
              <span className="font-semibold text-foreground">{formatRupiah(data.totalOtherIncome)}</span>
            </div>
          </div>
        </div>

        {/* Total Pengeluaran */}
        <div className="bg-card rounded-3xl border border-border p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Total Pengeluaran</span>
              <span className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m0-6l-6 6m6-6l6 6" transform="rotate(0 12 12)" />
                </svg>
              </span>
            </div>
            <p className="font-heading text-2xl font-bold text-amber-600 mt-2">{formatRupiah(data.totalPengeluaran)}</p>
          </div>
          <p className="mt-4 pt-3 border-t border-border text-xs text-muted-foreground flex items-center gap-1.5">
            Dari {data.expenses.length} transaksi pengeluaran tercatat
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 border-b border-border pb-px">
          <button
            onClick={() => setActiveTab("expenses")}
            className={`pb-3 px-1 text-sm font-bold border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === "expenses"
                ? "border-amber-600 text-amber-600"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <span> Riwayat Pengeluaran Kas</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 font-bold">
              {data.expenses.length}
            </span>
          </button>
          <button
            onClick={() => setActiveTab("incomes")}
            className={`pb-3 px-1 text-sm font-bold border-b-2 transition-colors flex items-center gap-2 ml-6 ${
              activeTab === "incomes"
                ? "border-emerald-600 text-emerald-600"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <span> Pemasukan Lainnya</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 font-bold">
              {data.otherIncomes.length}
            </span>
          </button>
        </div>

        {/* Tab Content */}
        {activeTab === "expenses" ? (
          <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Tanggal</th>
                    <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Keperluan / Judul</th>
                    <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Kategori</th>
                    <th className="text-right px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.expenses.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground text-sm">
                        Belum ada riwayat pengeluaran kas yang tercatat.
                      </td>
                    </tr>
                  ) : (
                    data.expenses.map((exp) => (
                      <tr key={exp.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-6 py-4 text-muted-foreground whitespace-nowrap">
                          {format(new Date(exp.date), "dd MMM yyyy", { locale: localeId })}
                        </td>
                        <td className="px-6 py-4">
                          <p className="font-semibold text-foreground">{exp.title}</p>
                          {exp.description && <p className="text-xs text-muted-foreground mt-0.5">{exp.description}</p>}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-700 border border-amber-500/20">
                            {exp.category}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right font-bold text-amber-600 whitespace-nowrap">
                          - {formatRupiah(exp.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Tanggal</th>
                    <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Sumber / Judul</th>
                    <th className="text-left px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Kategori</th>
                    <th className="text-right px-6 py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.otherIncomes.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground text-sm">
                        Belum ada riwayat pemasukan lainnya yang tercatat.
                      </td>
                    </tr>
                  ) : (
                    data.otherIncomes.map((inc) => (
                      <tr key={inc.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-6 py-4 text-muted-foreground whitespace-nowrap">
                          {format(new Date(inc.date), "dd MMM yyyy", { locale: localeId })}
                        </td>
                        <td className="px-6 py-4">
                          <p className="font-semibold text-foreground">{inc.title}</p>
                          {inc.description && <p className="text-xs text-muted-foreground mt-0.5">{inc.description}</p>}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-700 border border-emerald-500/20">
                            {inc.category}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right font-bold text-emerald-600 whitespace-nowrap">
                          + {formatRupiah(inc.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
