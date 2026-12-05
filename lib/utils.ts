import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount)
}

const MONTHS_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
]

export function formatBulan(month: number, year: number): string {
  return `${MONTHS_ID[month - 1]} ${year}`
}

/**
 * Menghitung nominal QRIS (gross-up) secara konsisten di seluruh aplikasi
 * agar setelah dipotong MDR (%), kas bersih yang diterima tetap utuh = netAmount.
 */
export function calculateQrisMdr(netAmount: number, mdrPct: number | string) {
  const net = Math.max(0, Math.round(Number(netAmount) || 0))
  const pct = Number(mdrPct) || 0
  if (pct <= 0 || pct >= 100 || net === 0) {
    return { netAmount: net, mdrAmount: 0, grossAmount: net }
  }
  const grossAmount = Math.ceil(net / (1 - pct / 100))
  const mdrAmount = grossAmount - net
  return { netAmount: net, mdrAmount, grossAmount }
}

export function getInvoiceTitle(
  invoice: { title?: string | null; isCustom?: boolean | null; billingPeriodId?: string | null },
  period?: { month: number; year: number } | null
): string {
  if (invoice.title) return invoice.title
  if (period?.month && period?.year) return formatBulan(period.month, period.year)
  if (invoice.isCustom || invoice.billingPeriodId === "custom") return "Tagihan Khusus"
  return "Tagihan Kas"
}

export function getInvoiceDueDate(
  invoice: { dueDate?: Date | string | null },
  period?: { dueDate?: Date | string | null } | null
): Date | null {
  if (invoice.dueDate) return new Date(invoice.dueDate)
  if (period?.dueDate) return new Date(period.dueDate)
  return null
}
