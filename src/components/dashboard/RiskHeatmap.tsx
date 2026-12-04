'use client'

import { motion } from 'framer-motion'
import { useRouter } from 'next/navigation'
import type { Risk, RiskLevel } from '@/types'
import { cn } from '@/lib/utils'
import { calculateInherentLevel } from '@/lib/rcsa'
import { countHeatmap } from '@/lib/heatmap'

interface RiskHeatmapProps {
  risks: Risk[]
}

// One source for cell + legend colours so they cannot drift apart.
const LEVEL_STYLES: { level: RiskLevel; label: string; cell: string; dot: string }[] = [
  { level: 'minimal',  label: 'Minimal',  cell: 'bg-risk-minimal text-white',     dot: 'bg-risk-minimal' },
  { level: 'low',      label: 'Low',      cell: 'bg-risk-low text-white',         dot: 'bg-risk-low' },
  { level: 'medium',   label: 'Medium',   cell: 'bg-risk-medium text-slate-900',  dot: 'bg-risk-medium' },
  { level: 'high',     label: 'High',     cell: 'bg-risk-high text-white',        dot: 'bg-risk-high' },
  { level: 'critical', label: 'Very High', cell: 'bg-risk-critical text-white',    dot: 'bg-risk-critical' },
]

const AXIS = [1, 2, 3, 4, 5]

export function RiskHeatmap({ risks }: RiskHeatmapProps) {
  const router = useRouter()
  const { cells, plotted, unrated } = countHeatmap(risks)
  const rows = [...AXIS].reverse() // impact 5 at the top

  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-5">
        <div>
          <h3 className="text-sm font-semibold" style={{ color: 'var(--foreground)' }}>Risk Heatmap</h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--muted-fg)' }}>
            Open risks · inherent rating · {plotted} plotted{unrated > 0 ? ` (${unrated} unrated)` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px]" style={{ color: 'var(--muted-fg)' }}>
          {LEVEL_STYLES.map(s => (
            <span key={s.level} className="flex items-center gap-1"><span className={cn('w-2 h-2 rounded', s.dot)} />{s.label}</span>
          ))}
        </div>
      </div>

      <div className="flex gap-2">
        <div className="flex items-center">
          <span className="text-[10px] -rotate-90 whitespace-nowrap" style={{ color: 'var(--muted-fg)' }}>Impact →</span>
        </div>
        <div className="flex-1">
          <div className="grid grid-cols-5 gap-px overflow-hidden rounded-[var(--radius)] border" style={{ background: 'var(--border)', borderColor: 'var(--border)' }}>
            {rows.flatMap(impact => AXIS.map(likelihood => {
              const count = cells.get(`${likelihood}-${impact}`) ?? 0
              const level = calculateInherentLevel(likelihood, impact)
              const style = LEVEL_STYLES.find(s => s.level === level)
              const i = (5 - impact) * 5 + likelihood
              return (
                <motion.div
                  key={`${likelihood}-${impact}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: i * 0.01, duration: 0.2 }}
                  onClick={count > 0 ? () => router.push('/risks') : undefined}
                  role={count > 0 ? 'button' : undefined}
                  className={cn(
                    'h-11 flex items-center justify-center text-sm font-semibold tabular-nums',
                    count > 0
                      ? cn('cursor-pointer transition-opacity hover:opacity-85', style?.cell)
                      : 'cursor-default'
                  )}
                  // empty cells: opaque faint zone tint so the matrix stays readable
                  style={count > 0 ? undefined : { background: `color-mix(in srgb, var(--risk-${level}) 9%, var(--card))` }}
                  title={`L${likelihood} × I${impact} · ${style?.label ?? level} — ${count} risk${count === 1 ? '' : 's'}${count > 0 ? ' · open Risk Register' : ''}`}
                >
                  {count > 0 ? count : ''}
                </motion.div>
              )
            }))}
          </div>
          <div className="grid grid-cols-5 mt-1.5">
            {AXIS.map(l => (
              <div key={l} className="text-center text-[10px]" style={{ color: 'var(--muted-fg)' }}>{l}</div>
            ))}
          </div>
          <p className="text-center text-[10px] mt-1" style={{ color: 'var(--muted-fg)' }}>Probability →</p>
        </div>
      </div>
    </div>
  )
}
