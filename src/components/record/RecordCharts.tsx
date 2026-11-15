import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

export const CHART_COLORS: string[] = [
  '#198754',
  '#0d6efd',
  '#ffc107',
  '#dc3545',
  '#6f42c1',
  '#0dcaf0',
  '#fd7e14',
  '#20c997',
  '#e83e8c',
  '#64748b',
]

const TIP_STYLE = {
  borderRadius: 10,
  border: '1px solid #e2e8f0',
  boxShadow: '0 8px 24px rgba(15,23,42,.08)',
  fontSize: 12,
}

export interface DonutSegment {
  label: string
  value: number
  color: string
}

export function DonutChart({
  segments,
  centerLabel,
  centerValue,
  height = 180,
}: {
  segments: DonutSegment[]
  centerLabel?: string
  centerValue?: number
  height?: number
}) {
  const data = segments.filter((s) => s.value > 0)
  if (!data.length) return <p className="text-sm text-gray-400 text-center py-8">Tidak ada data</p>
  const total = data.reduce((a, s) => a + s.value, 0)
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative shrink-0" style={{ width: height, height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="label" innerRadius="62%" outerRadius="90%" paddingAngle={2} strokeWidth={0}>
              {data.map((s, i) => (
                <Cell key={i} fill={s.color} />
              ))}
            </Pie>
            <Tooltip contentStyle={TIP_STYLE} />
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-2xl font-bold text-gray-800 tabular-nums">{centerValue ?? total}</span>
          <span className="text-[11px] text-gray-500">{centerLabel}</span>
        </div>
      </div>
      <div className="flex-1 min-w-[180px] space-y-1.5">
        {data.map((s) => (
          <div key={s.label} className="flex items-center justify-between text-sm gap-3">
            <span className="flex items-center gap-2 text-gray-600 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
              <span className="truncate">{s.label}</span>
            </span>
            <span className="font-semibold text-gray-800 tabular-nums">{s.value}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export interface BarSeries {
  dataKey: string
  name: string
  color: string
  data: number[]
}

export function BarTrend({ labels, series, height = 230 }: { labels: string[]; series: BarSeries[]; height?: number }) {
  const rows = labels.map((label, i) => {
    const r: Record<string, unknown> = { label }
    series.forEach((s) => {
      r[s.dataKey] = s.data[i] ?? 0
    })
    return r
  })
  if (!rows.length) return <p className="text-sm text-gray-400 text-center py-8">Tidak ada data</p>
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 4, right: 12, left: -14, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#f1f5f9" />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: '#f8fafc' }} contentStyle={TIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          {series.map((s) => (
            <Bar key={s.dataKey} dataKey={s.dataKey} name={s.name} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={34} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
