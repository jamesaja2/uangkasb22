import nodemailer from "nodemailer"
import { format } from "date-fns"
import { id as localeId } from "date-fns/locale"

function createTransporter() {
  if (!process.env.SMTP_HOST) {
    return null
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === "true" || Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER
      ? {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        }
      : undefined,
  })
}

function formatRupiah(amount: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(amount)
}

const MONTHS_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
]

export async function sendInvoiceEmail(data: {
  to: string
  orgName: string
  month?: number | null
  year?: number | null
  title?: string | null
  baseAmount: number
  penaltyAmount: number
  totalAmount: number
  dueDate: Date
  invoiceId: string
  status: string
}): Promise<{ success: boolean; error?: string }> {
  const periodLabel = data.title
    ? data.title
    : data.month && data.year
      ? `${MONTHS_ID[data.month - 1]} ${data.year}`
      : "Tagihan Kas"
  const dueDateStr = format(data.dueDate, "d MMMM yyyy", { locale: localeId })
  const isOverdue = data.status === "overdue"
  const subject = isOverdue
    ? `[DENDA] Tagihan ${periodLabel} - ${data.orgName}`
    : `Tagihan ${periodLabel} - ${data.orgName}`

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8"/>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; background: #f6f7f9; margin: 0; padding: 0; }
    .container { max-width: 560px; margin: 32px auto; background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 16px rgba(0,0,0,0.08); }
    .header { background: #1a365d; color: #fff; padding: 28px 32px; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .header p { margin: 4px 0 0; opacity: 0.8; font-size: 13px; }
    .body { padding: 28px 32px; }
    .status-badge { display: inline-block; padding: 4px 14px; border-radius: 20px; font-size: 12px; font-weight: 600; margin-bottom: 20px; background: ${isOverdue ? "#FEE2E2" : "#DCFCE7"}; color: ${isOverdue ? "#991B1B" : "#166534"}; }
    .detail-row { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #f0f0f0; font-size: 14px; }
    .detail-row:last-child { border-bottom: none; }
    .detail-label { color: #6b7280; }
    .detail-value { font-weight: 600; color: #111827; }
    .total-row { background: #f8fafc; border-radius: 8px; padding: 14px 16px; margin-top: 16px; display: flex; justify-content: space-between; }
    .total-label { font-size: 14px; font-weight: 600; color: #374151; }
    .total-value { font-size: 18px; font-weight: 700; color: #1a365d; }
    .cta { text-align: center; margin: 24px 0 8px; }
    .btn { display: inline-block; background: #1a365d; color: #fff !important; padding: 12px 32px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 14px; }
    .footer { background: #f8fafc; padding: 16px 32px; font-size: 12px; color: #9ca3af; text-align: center; border-top: 1px solid #e5e7eb; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${data.orgName}</h1>
      <p>Tagihan Iuran Kas Bulanan</p>
    </div>
    <div class="body">
      <span class="status-badge">${isOverdue ? "TERLAMBAT - Ada Denda" : "Belum Dibayar"}</span>
      <p style="font-size:15px;color:#374151;margin-bottom:20px;">Halo, berikut adalah tagihan <strong>${periodLabel}</strong> untuk Anda.</p>
      <div>
        <div class="detail-row">
          <span class="detail-label">Iuran Pokok</span>
          <span class="detail-value">${formatRupiah(data.baseAmount)}</span>
        </div>
        ${data.penaltyAmount > 0 ? `
        <div class="detail-row">
          <span class="detail-label" style="color:#dc2626;">Denda Keterlambatan</span>
          <span class="detail-value" style="color:#dc2626;">+ ${formatRupiah(data.penaltyAmount)}</span>
        </div>` : ""}
        <div class="detail-row">
          <span class="detail-label">Jatuh Tempo</span>
          <span class="detail-value">${dueDateStr}</span>
        </div>
      </div>
      <div class="total-row">
        <span class="total-label">Total yang Harus Dibayar</span>
        <span class="total-value">${formatRupiah(data.totalAmount)}</span>
      </div>
      <div class="cta">
        <a href="${process.env.NEXT_PUBLIC_APP_URL || "https://kas.jamestimothy.com"}/member/invoices/${data.invoiceId}" class="btn">Bayar Sekarang via QRIS</a>
      </div>
      <p style="font-size:12px;color:#9ca3af;text-align:center;">Atau bayar tunai langsung kepada admin.</p>
    </div>
    <div class="footer">
      Email ini dikirim otomatis oleh sistem ${data.orgName}. Mohon tidak membalas email ini.
    </div>
  </div>
</body>
</html>
`
  const transporter = createTransporter()
  if (!transporter) {
    const errorMsg = "SMTP_HOST belum dikonfigurasi di Environment Variables."
    console.warn("[SMTP Error]", errorMsg)
    return { success: false, error: errorMsg }
  }

  const fromAddress = process.env.SMTP_FROM || process.env.SMTP_USER || "noreply@kasku.id"

  try {
    await transporter.sendMail({
      from: `"${data.orgName}" <${fromAddress}>`,
      to: data.to,
      subject,
      html,
    })
    console.log("[SMTP] Invoice email sent to", data.to)
    return { success: true }
  } catch (error: any) {
    console.error("[SMTP] Error sending invoice email:", error)
    return { success: false, error: error?.message || String(error) }
  }
}

export async function sendPaymentSuccessEmail(data: {
  to: string
  orgName: string
  month?: number | null
  year?: number | null
  title?: string | null
  amount: number
  method: string
  paidAt: Date
  invoiceId: string
}): Promise<{ success: boolean; error?: string }> {
  const periodStr = data.title
    ? data.title
    : data.month && data.year
      ? `${MONTHS_ID[data.month - 1]} ${data.year}`
      : "Iuran Kas"
  const paidAtStr = format(data.paidAt, "d MMMM yyyy HH:mm", { locale: localeId })
  const subject = `[LUNAS] Bukti Pembayaran ${periodStr} - ${data.orgName}`

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8"/>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; background: #f6f7f9; margin: 0; padding: 0; }
    .container { max-width: 560px; margin: 32px auto; background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 16px rgba(0,0,0,0.08); }
    .header { background: #166534; color: #fff; padding: 28px 32px; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .header p { margin: 4px 0 0; opacity: 0.9; font-size: 13px; }
    .body { padding: 28px 32px; }
    .status-badge { display: inline-block; padding: 4px 14px; border-radius: 20px; font-size: 12px; font-weight: 600; margin-bottom: 20px; background: #DCFCE7; color: #166534; }
    .detail-row { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #f0f0f0; font-size: 14px; }
    .detail-row:last-child { border-bottom: none; }
    .detail-label { color: #6b7280; }
    .detail-value { font-weight: 600; color: #111827; }
    .total-row { background: #f8fafc; border-radius: 8px; padding: 14px 16px; margin-top: 16px; display: flex; justify-content: space-between; }
    .total-label { font-size: 14px; font-weight: 600; color: #374151; }
    .total-value { font-size: 18px; font-weight: 700; color: #166534; }
    .cta { text-align: center; margin: 24px 0 8px; }
    .btn { display: inline-block; background: #166534; color: #fff !important; padding: 12px 32px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 14px; }
    .footer { background: #f8fafc; padding: 16px 32px; font-size: 12px; color: #9ca3af; text-align: center; border-top: 1px solid #e5e7eb; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${data.orgName}</h1>
      <p>Bukti Pembayaran Elektronik</p>
    </div>
    <div class="body">
      <span class="status-badge">✔ LUNAS & DIVERIFIKASI</span>
      <p style="font-size:15px;color:#374151;margin-bottom:20px;">Halo, terima kasih! Pembayaran untuk iuran <strong>${periodStr}</strong> telah berhasil distatuskan <strong>Lunas</strong> di sistem kami.</p>
      <div>
        <div class="detail-row">
          <span class="detail-label">Periode Iuran</span>
          <span class="detail-value">${periodStr}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Metode Pembayaran</span>
          <span class="detail-value">${data.method}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Waktu Konfirmasi</span>
          <span class="detail-value">${paidAtStr} WIB</span>
        </div>
      </div>
      <div class="total-row">
        <span class="total-label">Total Dibayar</span>
        <span class="total-value">${formatRupiah(data.amount)}</span>
      </div>
      <div class="cta">
        <a href="${process.env.NEXT_PUBLIC_APP_URL || "https://kas.jamestimothy.com"}/member/invoices/${data.invoiceId}" class="btn">Lihat Detail Bukti di Website</a>
      </div>
    </div>
    <div class="footer">
      Email ini dikirim otomatis oleh sistem ${data.orgName}. Mohon tidak membalas email ini.
    </div>
  </div>
</body>
</html>
`
  const transporter = createTransporter()
  if (!transporter) {
    const errorMsg = "SMTP_HOST belum dikonfigurasi di Environment Variables."
    console.warn("[SMTP Error]", errorMsg)
    return { success: false, error: errorMsg }
  }

  const fromAddress = process.env.SMTP_FROM || process.env.SMTP_USER || "noreply@kasku.id"

  try {
    await transporter.sendMail({
      from: `"${data.orgName}" <${fromAddress}>`,
      to: data.to,
      subject,
      html,
    })
    console.log("[SMTP] Payment success email sent to", data.to)
    return { success: true }
  } catch (error: any) {
    console.error("[SMTP] Error sending payment success email:", error)
    return { success: false, error: error?.message || String(error) }
  }
}
