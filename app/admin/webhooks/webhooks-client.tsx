"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { id as localeId } from "date-fns/locale"
import type { WebhookLog } from "@/lib/db/schema"

export default function WebhooksClient({ initialLogs }: { initialLogs: WebhookLog[] }) {
  const router = useRouter()
  const [logs, setLogs] = useState<WebhookLog[]>(initialLogs)
  const [selectedLog, setSelectedLog] = useState<WebhookLog | null>(null)
  const [activeTab, setActiveTab] = useState<"payload" | "headers">("payload")
  const [copied, setCopied] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)

  const webhookUrl = typeof window !== "undefined"
    ? `${window.location.origin}/api/webhook/qris`
    : "https://kas.jamestimothy.com/api/webhook/qris"

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  function handleRefresh() {
    setIsRefreshing(true)
    router.refresh()
    setTimeout(() => setIsRefreshing(false), 800)
  }

  const totalLogs = logs.length
  const successLogs = logs.filter((l) => l.status === "SUCCESS").length
  const failedLogs = logs.filter((l) => l.status === "FAILED").length

  function formatJson(str: string | null) {
    if (!str) return "—"
    try {
      return JSON.stringify(JSON.parse(str), null, 2)
    } catch {
      return str
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">Webhook Logs Internal</h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            Log notifikasi transaksi otomatis (`payment.paid`) dari Multi-Site QRIS Gateway
          </p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center gap-2 bg-card text-foreground border border-border px-4 py-2 rounded-xl hover:bg-muted/50 transition-colors text-sm font-medium shadow-xs disabled:opacity-50"
        >
          <svg
            className={`w-4 h-4 text-muted-foreground ${isRefreshing ? "animate-spin" : ""}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          {isRefreshing ? "Memperbarui..." : "Segarkan Log"}
        </button>
      </div>

      {/* Webhook URL Instruction Box */}
      <div className="bg-blue-50/60 border border-blue-200/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
        <div className="space-y-1">
          <p className="font-semibold text-blue-900 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse" />
            URL Webhook untuk Admin Panel QRIS Gateway (`payments.jamestimothy.com/admin`):
          </p>
          <code className="text-xs font-mono bg-blue-100/70 text-blue-800 px-2.5 py-1 rounded-md inline-block break-all">
            {webhookUrl}
          </code>
          <p className="text-xs text-blue-800/80 pt-0.5">
            Opsional keamanan ekstra: pasang <code className="font-mono">GATEWAY_WEBHOOK_SECRET</code> di Vercel sesuai <code className="font-mono">webhook_secret</code> site Anda.
          </p>
        </div>
        <button
          onClick={() => copyToClipboard(webhookUrl)}
          className="shrink-0 bg-blue-600 text-white hover:bg-blue-700 text-xs font-semibold px-3.5 py-2 rounded-xl transition-colors shadow-xs"
        >
          {copied ? "✓ Tersalin!" : "Salin URL"}
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-card rounded-2xl border border-border p-4 shadow-xs">
          <span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Total Request</span>
          <p className="font-heading text-2xl font-bold text-foreground mt-1">{totalLogs}</p>
        </div>
        <div className="bg-card rounded-2xl border border-border p-4 shadow-xs">
          <span className="text-xs text-emerald-600 font-semibold uppercase tracking-wider">Berhasil Diproses</span>
          <p className="font-heading text-2xl font-bold text-emerald-600 mt-1">{successLogs}</p>
        </div>
        <div className="bg-card rounded-2xl border border-border p-4 shadow-xs">
          <span className="text-xs text-red-600 font-semibold uppercase tracking-wider">Gagal / Ditolak</span>
          <p className="font-heading text-2xl font-bold text-red-600 mt-1">{failedLogs}</p>
        </div>
      </div>

      {/* Logs Table */}
      <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground font-semibold uppercase tracking-wider">
                <th className="text-left px-6 py-3">Waktu (WIB)</th>
                <th className="text-left px-6 py-3">Provider</th>
                <th className="text-left px-6 py-3">Invoice / Order ID</th>
                <th className="text-left px-6 py-3">Status</th>
                <th className="text-center px-6 py-3">HTTP Code</th>
                <th className="text-left px-6 py-3 hidden md:table-cell">IP Address</th>
                <th className="text-right px-6 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {logs.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">
                    Belum ada webhook yang masuk. Pastikan URL Webhook di atas sudah dipasang pada pengaturan site di Admin Panel QRIS Gateway.
                  </td>
                </tr>
              )}
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-muted/20 transition-colors">
                  <td className="px-6 py-3.5 text-xs text-muted-foreground whitespace-nowrap">
                    {format(new Date(l.createdAt), "d MMM yyyy, HH:mm:ss", { locale: localeId })}
                  </td>
                  <td className="px-6 py-3.5 uppercase font-mono text-xs font-semibold text-foreground">
                    {l.provider}
                  </td>
                  <td className="px-6 py-3.5 font-mono text-xs text-foreground font-medium">
                    {l.orderId || "—"}
                  </td>
                  <td className="px-6 py-3.5">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                        l.status === "SUCCESS"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : l.status === "FAILED"
                          ? "bg-red-50 text-red-700 border-red-200"
                          : "bg-amber-50 text-amber-700 border-amber-200"
                      }`}
                    >
                      {l.status}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-center font-mono text-xs">
                    <span
                      className={`px-2 py-0.5 rounded-md font-semibold ${
                        (l.responseStatus || 200) < 400
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {l.responseStatus || 200}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-xs text-muted-foreground font-mono hidden md:table-cell">
                    {l.ipAddress || "—"}
                  </td>
                  <td className="px-6 py-3.5 text-right">
                    <button
                      onClick={() => setSelectedLog(l)}
                      className="text-xs text-primary hover:underline font-semibold"
                    >
                      Lihat Data
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Inspector Payload */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-card rounded-2xl border border-border shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <div>
                <h2 className="font-heading font-bold text-base text-foreground">Detail Webhook Log</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  ID Order: <span className="font-mono text-foreground font-semibold">{selectedLog.orderId || "—"}</span>
                </p>
              </div>
              <button
                onClick={() => setSelectedLog(null)}
                className="text-muted-foreground hover:text-foreground p-1 rounded-lg transition-colors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Error banner if any */}
            {selectedLog.errorMessage && (
              <div className="bg-red-50 border-b border-red-200 px-6 py-3 text-xs text-red-800 font-medium">
                <strong>Error Detail:</strong> {selectedLog.errorMessage}
              </div>
            )}

            {/* Tabs */}
            <div className="flex border-b border-border px-6 pt-2 bg-muted/20 gap-4 text-xs font-semibold">
              <button
                onClick={() => setActiveTab("payload")}
                className={`py-2 border-b-2 transition-colors ${
                  activeTab === "payload"
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                Payload Body (JSON)
              </button>
              <button
                onClick={() => setActiveTab("headers")}
                className={`py-2 border-b-2 transition-colors ${
                  activeTab === "headers"
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                Request Headers
              </button>
            </div>

            {/* Content Viewer */}
            <div className="p-6 overflow-y-auto flex-1 bg-slate-950 text-slate-100 font-mono text-xs">
              <pre className="whitespace-pre-wrap break-all leading-relaxed">
                {activeTab === "payload"
                  ? formatJson(selectedLog.payload)
                  : formatJson(selectedLog.headers)}
              </pre>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 border-t border-border bg-muted/20 flex justify-between items-center text-xs">
              <span className="text-muted-foreground">
                Waktu: {format(new Date(selectedLog.createdAt), "d MMM yyyy HH:mm:ss", { locale: localeId })} WIB
              </span>
              <button
                onClick={() => copyToClipboard(activeTab === "payload" ? selectedLog.payload || "" : selectedLog.headers || "")}
                className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-all text-xs"
              >
                Salin JSON
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
