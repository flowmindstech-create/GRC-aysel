// Enum dəyərlərinin göstərilən (İngiliscə) etiketləri — tək mənbə.
// Bazadakı dəyər dəyişmir: 'critical' bazada qalır, ekranda "Very High" görünür.

const fallback = (v: string) => v.replace(/_/g, ' ')

function look(map: Record<string, string>, v?: string | null): string {
  if (!v) return '—'
  return map[v] ?? fallback(v)
}

// Monitorinq svetoforu (KRI, KPI)
export const MONITORING_STATUS_LABELS: Record<string, string> = {
  green: 'Green',
  amber: 'Amber',
  red: 'Red',
}

// Nəzarət effektivliyi statusu (KCI, Control Library)
export const EFFECTIVENESS_LABELS: Record<string, string> = {
  effective: 'Effective',
  partially_effective: 'Partially effective',
  ineffective: 'Ineffective',
  na: 'Not tested',
  not_tested: 'Not tested',
}

// Nəzarət test nəticəsi (checklist)
export const CONTROL_TEST_LABELS: Record<string, string> = {
  pass: 'Pass',
  partial: 'Partial',
  fail: 'Fail',
  na: 'Not tested',
}

// RCSA nəzarət qiyməti (1-5 balın söz qarşılığı)
export const CONTROL_RATING_LABELS: Record<string, string> = {
  strong: 'Strong',
  relatively_strong: 'Relatively Strong',
  adequate: 'Adequate',
  relatively_adequate: 'Relatively Adequate',
  weak: 'Weak or None',
}

// Risk / insident səviyyəsi və ciddiliyi
export const LEVEL_LABELS: Record<string, string> = {
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Very High',
  info: 'Info',
}

// Öhdəlik uyğunluq statusu
export const OBLIGATION_STATUS_LABELS: Record<string, string> = {
  compliant: 'Compliant',
  non_compliant: 'Non-compliant',
  under_review: 'Under review',
  not_applicable: 'Not applicable',
}

// Risk reyestri statusu (6 mərhələli model)
export const RISK_STATUS_LABELS: Record<string, string> = {
  backlog: 'Backlog',
  open: 'Open',
  in_progress: 'In progress',
  review: 'Under review',
  solved: 'Solved',
  done: 'Done',
}

// İnsident statusu və iş axını mərhələsi
export const INCIDENT_STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  backlog: 'Backlog',
  in_progress: 'In progress',
  review_by_risk_manager: 'Review by Risk Manager',
  review: 'Under review',
  solved: 'Solved',
  done: 'Done',
  closed: 'Closed',
}

export const WORKFLOW_STAGE_LABELS: Record<string, string> = {
  intake: 'Intake',
  investigation: 'Investigation',
  resolution: 'Resolution',
  closure: 'Closure',
}

// Dövrilik
export const FREQUENCY_LABELS: Record<string, string> = {
  continuous: 'Continuous',
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  annual: 'Annual',
  ad_hoc: 'Ad-hoc',
}

export const monitoringStatusLabel = (v?: string | null) => look(MONITORING_STATUS_LABELS, v)
export const effectivenessLabel    = (v?: string | null) => look(EFFECTIVENESS_LABELS, v)
export const controlTestLabel      = (v?: string | null) => look(CONTROL_TEST_LABELS, v)
export const controlRatingLabel    = (v?: string | null) => look(CONTROL_RATING_LABELS, v)
export const levelLabel            = (v?: string | null) => look(LEVEL_LABELS, v)
export const obligationStatusLabel = (v?: string | null) => look(OBLIGATION_STATUS_LABELS, v)
export const riskStatusLabel       = (v?: string | null) => look(RISK_STATUS_LABELS, v)
export const incidentStatusLabel   = (v?: string | null) => look(INCIDENT_STATUS_LABELS, v)
export const workflowStageLabel    = (v?: string | null) => look(WORKFLOW_STAGE_LABELS, v)
export const frequencyLabel        = (v?: string | null) => look(FREQUENCY_LABELS, v)
