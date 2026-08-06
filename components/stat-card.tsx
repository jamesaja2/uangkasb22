import { cn } from "@/lib/utils"

interface StatCardProps {
  label: string
  value: string | number
  sub?: string
  accent?: "default" | "success" | "warning" | "danger"
  icon?: React.ReactNode
}

export function StatCard({ label, value, sub, accent = "default", icon }: StatCardProps) {
  const accentClass = {
    default: "bg-primary/10 text-primary",
    success: "bg-green-100 text-green-700",
    warning: "bg-amber-100 text-amber-700",
    danger: "bg-red-100 text-red-700",
  }[accent]

  return (
    <div className="bg-card rounded-2xl border border-border p-5 flex items-start gap-4">
      {icon && (
        <div className={cn("flex-shrink-0 w-11 h-11 rounded-xl flex items-center justify-center", accentClass)}>
          {icon}
        </div>
      )}
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
        <p className="font-heading text-2xl font-bold text-foreground mt-0.5 leading-none">{value}</p>
        {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
      </div>
    </div>
  )
}
