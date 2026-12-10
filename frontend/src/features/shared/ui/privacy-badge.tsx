import React from "react"
import { ShieldCheck, Server } from "lucide-react"
import { cn } from "../utils"

interface PrivacyBadgeProps {
  mode: "local" | "server"
  label?: string
  detail?: string
  className?: string
}

export const PrivacyBadge: React.FC<PrivacyBadgeProps> = ({
  mode,
  label,
  detail,
  className,
}) => {
  const isLocal = mode === "local"
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl border text-xs",
        isLocal
          ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300"
          : "bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300",
        className
      )}
    >
      <div className="flex items-center gap-2 font-bold">
        {isLocal ? (
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
        ) : (
          <Server className="w-4 h-4 text-amber-500 shrink-0" />
        )}
        <span>
          {label ||
            (isLocal
              ? "100% Private • Processed Locally in Your Browser"
              : "Server-Assisted Processing")}
        </span>
      </div>
      {detail && (
        <span className="text-[11px] opacity-85 font-medium">{detail}</span>
      )}
    </div>
  )
}
