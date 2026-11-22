'use client'

import { motion } from 'framer-motion'

interface Props { score: number }

// Per-framework figures used to be hardcoded (72/58/81) — removed until real per-framework data exists.
export function ComplianceGauge({ score }: Props) {
  const pct = Math.max(0, Math.min(100, Math.round(score)))
  const tone = pct >= 80 ? 'low' : pct >= 60 ? 'medium' : 'critical'
  const verdict = pct >= 80 ? 'On track' : pct >= 60 ? 'Needs attention' : 'Below target'

  return (
    <div className="card p-5">
      <h3 className="text-sm font-semibold" style={{ color: 'var(--foreground)' }}>Compliance score</h3>
      <p className="text-xs mt-0.5" style={{ color: 'var(--muted-fg)' }}>Controls passing their last test (N/A excluded)</p>

      <div className="flex items-baseline gap-3 mt-6">
        <span className="text-5xl font-semibold tracking-tight tabular-nums" style={{ color: 'var(--foreground)' }}>{pct}%</span>
        <span className="text-sm font-medium" style={{ color: `var(--risk-${tone}-fg)` }}>{verdict}</span>
      </div>

      <div className="relative h-2 mt-4 rounded-full overflow-hidden" style={{ background: 'var(--muted)' }}>
        <motion.div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ background: `var(--risk-${tone})` }}
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        />
        {/* 80% = the existing "on track" threshold */}
        <span className="absolute inset-y-0 w-px" style={{ left: '80%', background: 'var(--foreground)', opacity: 0.35 }} />
      </div>
      <div className="flex justify-between text-[11px] mt-1.5 tabular-nums" style={{ color: 'var(--muted-fg)' }}>
        <span>0%</span><span>80% on track</span><span>100%</span>
      </div>
    </div>
  )
}
