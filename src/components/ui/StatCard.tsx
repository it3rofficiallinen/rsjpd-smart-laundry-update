import { ReactNode } from 'react'

interface StatCardProps {
  label: string
  value: ReactNode
  icon?: ReactNode
  color: string
  onClick?: () => void
  hint?: string
  delay?: number
}

export function StatCard({ label, value, icon, color, onClick, hint, delay = 0 }: StatCardProps) {
  return (
    <div
      onClick={onClick}
      className={`card p-5 transition-all duration-200 hover:shadow-card-hover hover:-translate-y-0.5 animate-fade-in-up ${
        onClick ? 'cursor-pointer' : ''
      }`}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-500">{label}</p>
          <p className="text-3xl font-bold text-gray-800 mt-1 tabular-nums">{value}</p>
          {hint && <p className="text-xs text-gray-400 mt-1">{hint}</p>}
        </div>
        {icon && (
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: `${color}15`, color }}>
            {icon}
          </div>
        )}
      </div>
    </div>
  )
}
