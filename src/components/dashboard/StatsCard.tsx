'use client'

import { cn } from '@/lib/utils'
import { useRouter } from 'next/navigation'
import type { LucideIcon } from 'lucide-react'
import { TrendingUp, TrendingDown, Minus } from 'lucide-react'
import { motion } from 'framer-motion'

interface StatsCardProps {
  title: string
  value: string | number
  subtitle?: string
  icon: LucideIcon
  iconColor?: string
  iconBg?: string
  trend?: { value: number; label: string }
  className?: string
  index?: number
  href?: string // when set, the whole card navigates on click
  bare?: boolean // render as a cell of a shared KPI strip instead of a standalone card
}

export function StatsCard({
  title, value, subtitle,
  trend, className, index = 0, href, bare = false,
}: StatsCardProps) {
  const router = useRouter()
  const TrendIcon = trend
    ? trend.value > 0 ? TrendingUp : trend.value < 0 ? TrendingDown : Minus
    : null

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: index * 0.07 }}
      onClick={href ? () => router.push(href) : undefined}
      role={href ? 'link' : undefined}
      tabIndex={href ? 0 : undefined}
      onKeyDown={href ? (e => { if (e.key === 'Enter') router.push(href) }) : undefined}
      className={cn(bare ? 'px-5 py-4' : 'card p-4 overflow-hidden', href && 'cursor-pointer transition-colors hover:bg-[var(--muted)]', className)}
    >
      <p className="text-[13px] font-medium mb-1.5" style={{ color: 'var(--muted-fg)' }}>{title}</p>

      <div className="flex items-center gap-2">
        <p className="text-[32px] leading-none font-semibold tracking-tight tabular-nums" style={{ color: 'var(--foreground)' }}>
          {value}
        </p>
        {trend && TrendIcon && (
          <span className={cn('flex items-center gap-1 text-xs font-semibold', trend.value > 0 ? 'text-risk-critical-fg' : 'text-risk-low-fg')}>
            <TrendIcon className="w-3 h-3" />{Math.abs(trend.value)}%
          </span>
        )}
      </div>
      {subtitle && (
        <p className="text-xs mt-2" style={{ color: 'var(--muted-fg)' }}>
          {subtitle}
        </p>
      )}
      {trend && (
        <p className="text-xs mt-2" style={{ color: 'var(--muted-fg)', opacity: 0.6 }}>
          {trend.label}
        </p>
      )}
    </motion.div>
  )
}
