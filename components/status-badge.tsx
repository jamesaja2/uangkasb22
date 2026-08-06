import { cn } from "@/lib/utils"

const STATUS_MAP: Record<string, { label: string; className: string }> = {
  paid: { label: "Lunas", className: "bg-green-100 text-green-700 border-green-200" },
  unpaid: { label: "Belum Bayar", className: "bg-amber-100 text-amber-700 border-amber-200" },
  overdue: { label: "Terlambat", className: "bg-red-100 text-red-700 border-red-200" },
}

export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_MAP[status] ?? { label: status, className: "bg-muted text-muted-foreground border-border" }
  return (
    <span className={cn("inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border", cfg.className)}>
      {cfg.label}
    </span>
  )
}
