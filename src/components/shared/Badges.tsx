import { cn } from '@/lib/utils'
import { levelLabel } from '@/lib/labels'
import type { RiskLevel, IncidentSeverity, ControlStatus, AuditStatus, VendorStatus, FindingSeverity, RiskStatus, IncidentStatus } from '@/types'
import { STATUS_CLASSES, statusLabel, normalizeStatus } from '@/lib/risk-status'

// ─── Risk Level Badge ─────────────────────────────────────────────────────────
const riskLevelStyles: Record<RiskLevel, string> = {
  critical: 'bg-risk-critical/12 text-risk-critical-fg border-risk-critical/25',
  high:     'bg-risk-high/12 text-risk-high-fg border-risk-high/25',
  medium:   'bg-risk-medium/12 text-risk-medium-fg border-risk-medium/25',
  low:      'bg-risk-low/12 text-risk-low-fg border-risk-low/25',
  minimal:  'bg-risk-minimal/12 text-risk-minimal-fg border-risk-minimal/25',
}
const riskLevelDot: Record<RiskLevel, string> = {
  critical: 'bg-risk-critical', high: 'bg-risk-high', medium: 'bg-risk-medium', low: 'bg-risk-low', minimal: 'bg-risk-minimal',
}

export function RiskLevelBadge({ level }: { level: RiskLevel }) {
  return (
    <span className={cn(
      'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border capitalize',
      riskLevelStyles[level]
    )}>
      <span className={cn('w-1.5 h-1.5 rounded-full', riskLevelDot[level])} />
      {levelLabel(level)}
    </span>
  )
}

// ─── Risk Status Badge ────────────────────────────────────────────────────────
// Statuses are the single source of truth in lib/risk-status.ts. Legacy values
// are normalized so old data still renders.
export function RiskStatusBadge({ status }: { status: RiskStatus | string }) {
  const s = normalizeStatus(status)
  return (
    <span className={cn('inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium', STATUS_CLASSES[s])}>
      {statusLabel(s)}
    </span>
  )
}

// ─── Incident Severity Badge ──────────────────────────────────────────────────
export function SeverityBadge({ severity }: { severity: IncidentSeverity | FindingSeverity }) {
  return <RiskLevelBadge level={severity as RiskLevel} />
}

// ─── Incident Status Badge ────────────────────────────────────────────────────
const incidentStatusStyles: Record<IncidentStatus, string> = {
  open:                   'bg-red-500/10 text-red-500',
  review_by_risk_manager: 'bg-amber-500/10 text-amber-500',
  root_cause_analysis:    'bg-purple-500/10 text-purple-400',
  resolution:             'bg-blue-500/10 text-blue-500',
  done:                   'bg-emerald-500/10 text-emerald-500',
  closed:                 'bg-slate-500/10 text-slate-500',
}

const incidentStatusLabels: Record<IncidentStatus, string> = {
  open: 'Open',
  review_by_risk_manager: 'Review by Risk Manager',
  root_cause_analysis: 'Root Cause Analysis',
  resolution: 'Resolution',
  done: 'Done',
  closed: 'Closed',
}

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  return (
    <span className={cn('inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap', incidentStatusStyles[status])}>
      {incidentStatusLabels[status] ?? status}
    </span>
  )
}

// ─── Control Status Badge ─────────────────────────────────────────────────────
const controlStatusStyles: Record<ControlStatus, string> = {
  pass:    'bg-green-500/10 text-green-500 border-green-500/20',
  fail:    'bg-red-500/10 text-red-500 border-red-500/20',
  partial: 'bg-yellow-500/10 text-risk-medium-fg border-yellow-500/20',
  na:      'bg-slate-500/10 text-slate-500 border-slate-500/20',
}

export function ControlStatusBadge({ status }: { status: ControlStatus }) {
  const labels = { pass: 'Pass', fail: 'Fail', partial: 'Partial', na: 'N/A' }
  return (
    <span className={cn('inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border', controlStatusStyles[status])}>
      {labels[status]}
    </span>
  )
}

// ─── Audit Status Badge ───────────────────────────────────────────────────────
const auditStatusStyles: Record<AuditStatus, string> = {
  planned:     'bg-blue-500/10 text-blue-500',
  in_progress: 'bg-orange-500/10 text-orange-500',
  completed:   'bg-green-500/10 text-green-500',
  cancelled:   'bg-slate-500/10 text-slate-500',
}

export function AuditStatusBadge({ status }: { status: AuditStatus }) {
  const label = status.replace('_', ' ')
  return (
    <span className={cn('inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize', auditStatusStyles[status])}>
      {label}
    </span>
  )
}

// ─── Vendor Status Badge ──────────────────────────────────────────────────────
const vendorStatusStyles: Record<VendorStatus, string> = {
  active:       'bg-green-500/10 text-green-500',
  inactive:     'bg-slate-500/10 text-slate-500',
  under_review: 'bg-yellow-500/10 text-risk-medium-fg',
  terminated:   'bg-red-500/10 text-red-500',
}

export function VendorStatusBadge({ status }: { status: VendorStatus }) {
  const label = status.replace('_', ' ')
  return (
    <span className={cn('inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize', vendorStatusStyles[status])}>
      {label}
    </span>
  )
}

