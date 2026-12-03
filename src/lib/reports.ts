import { db } from './db'
import { dbExt } from './db-extensions'
import { CATEGORY_LABELS } from './risk-categories'
import { ratingFromScore } from './rcsa'
import { isOpenRisk } from './visibility'
import {
  levelLabel, obligationStatusLabel, riskStatusLabel, incidentStatusLabel,
  workflowStageLabel, controlRatingLabel,
} from './labels'
import type { Control, Incident, Risk } from '@/types'

// Hesabatlar heç nə saxlamır — hər dəfə modulların canlı məlumatından qurulur,
// ona görə reyestrdə edilən dəyişiklik növbəti açılışda hesabatda görünür.

export type Tone = 'ok' | 'warn' | 'crit' | 'neutral'

export interface ReportMetric {
  label: string
  value: string | number
  tone?: Tone
  hint?: string
}

export interface ReportSection {
  title: string
  /** Cədvəl boş çıxdıqda göstərilən izah */
  empty?: string
  metrics?: ReportMetric[]
  columns?: string[]
  rows?: (string | number)[][]
  /** Cədvəl sətirlərinin tonu — sətir indeksi ilə eyni sırada */
  rowTones?: Tone[]
  note?: string
}

export interface GeneratedReport {
  definitionId: string
  title: string
  subtitle: string
  generatedAt: string
  sections: ReportSection[]
}

export interface ReportDefinition {
  id: string
  name: string
  description: string
  /** Hansı modullardan yığılır — kartda göstərilir */
  sources: string[]
  build: () => Promise<GeneratedReport>
}

// ── köməkçilər ──────────────────────────────────────────────────────────────

const fmtDate = (iso?: string | null) => iso ? new Date(iso).toLocaleDateString('en-GB') : '—'
// Məxrəc sıfırdırsa faiz mənasızdır — 0% yazmaq yanlış təəssürat yaradır
const pct = (n: number, d: number) => d === 0 ? '—' : `${Math.round((n / d) * 100)}%`
const num = (v: number | null | undefined, digits = 2) =>
  v === null || v === undefined ? '—' : Number(v).toFixed(digits)

function head(definitionId: string, title: string, subtitle: string, sections: ReportSection[]): GeneratedReport {
  return { definitionId, title, subtitle, generatedAt: new Date().toISOString(), sections }
}

const OPEN_INCIDENT = (i: Incident) => i.status !== 'done' && i.status !== 'closed'

// ── 1. Risk İştahası (RAS) hesabatı ────────────────────────────────────────

async function buildRasReport(): Promise<GeneratedReport> {
  const [kris, statements] = await Promise.all([dbExt.getKRIItems(), db.getRiskAppetite()])
  const ras = kris.filter(k => (k.kri_id ?? '').startsWith('RAS-'))
  const breach = ras.filter(k => k.appetite_breach || k.current_status === 'red')
  const amber = ras.filter(k => k.current_status === 'amber')

  const byArea = new Map<string, number>()
  for (const k of ras) {
    const label = k.risk_category ? (CATEGORY_LABELS[k.risk_category] ?? k.risk_category) : '—'
    byArea.set(label, (byArea.get(label) ?? 0) + 1)
  }

  return head('ras', 'Risk Appetite Report', 'Current state of RAS indicators and limit breaches', [
    {
      title: 'Summary',
      metrics: [
        { label: 'Indicators', value: ras.length },
        { label: 'Statements', value: statements.length },
        { label: 'Limit breaches', value: breach.length, tone: breach.length ? 'crit' : 'ok' },
        { label: 'Warning zone', value: amber.length, tone: amber.length ? 'warn' : 'ok' },
      ],
    },
    {
      title: 'Breakdown by risk area',
      columns: ['Risk area', 'Indicators'],
      rows: [...byArea.entries()].sort((a, b) => b[1] - a[1]),
      empty: 'No indicators',
    },
    {
      title: 'Indicators needing attention',
      columns: ['Code', 'Indicator', 'Current', 'Previous', 'Green', 'Amber', 'Red', 'Owner'],
      rows: [...breach, ...amber].map(k => [
        k.kri_id ?? '—', k.name, num(k.current_value), num(k.previous_value),
        k.threshold_green ?? '—', k.threshold_amber ?? '—', k.threshold_red ?? '—', k.risk_owner ?? '—',
      ]),
      rowTones: [...breach.map(() => 'crit' as Tone), ...amber.map(() => 'warn' as Tone)],
      empty: 'All indicators are within appetite',
      note: 'Indicators in breach or in the warning zone. Green indicators are not listed.',
    },
  ])
}

// ── 2. Nəzarət effektivliyi hesabatı ────────────────────────────────────────

async function buildControlReport(): Promise<GeneratedReport> {
  const controls = await db.getControls()
  const scored = controls.filter(c => c.effectiveness_score !== undefined && c.effectiveness_score !== null)
  const avg = scored.length
    ? scored.reduce((s, c) => s + Number(c.effectiveness_score), 0) / scored.length
    : null
  const untested = controls.filter(c => !c.last_tested_at)
  const failing = controls.filter(c => c.status === 'fail' || c.effectiveness_rating === 'ineffective')

  const weakest = [...scored]
    .sort((a, b) => Number(b.effectiveness_score) - Number(a.effectiveness_score))
    .slice(0, 10)

  const byFramework = new Map<string, { total: number; passed: number }>()
  for (const c of controls) {
    const e = byFramework.get(c.framework) ?? { total: 0, passed: 0 }
    e.total++
    if (c.status === 'pass') e.passed++
    byFramework.set(c.framework, e)
  }

  return head('controls', 'Control Effectiveness Report',
    'Design and implementation scores, test results and weak controls', [
    {
      title: 'Summary',
      metrics: [
        { label: 'Controls', value: controls.length },
        { label: 'Avg. effectiveness', value: avg === null ? '—' : avg.toFixed(2),
          tone: avg === null ? 'neutral' : avg <= 2.5 ? 'ok' : avg <= 3.5 ? 'warn' : 'crit',
          hint: '1 = strong, 5 = weak' },
        { label: 'Not assessed', value: controls.length - scored.length,
          tone: controls.length - scored.length ? 'warn' : 'ok' },
        { label: 'Not tested', value: untested.length, tone: untested.length ? 'warn' : 'ok' },
        { label: 'Failing', value: failing.length, tone: failing.length ? 'crit' : 'ok' },
      ],
    },
    {
      title: 'By framework',
      columns: ['Framework', 'Controls', 'Passing', 'Rate'],
      rows: [...byFramework.entries()].map(([fw, e]) => [fw, e.total, e.passed, pct(e.passed, e.total)]),
      empty: 'No controls',
    },
    {
      title: 'Weakest controls',
      columns: ['Code', 'Control', 'Design', 'Implementation', 'Effectiveness', 'Rating', 'Last tested'],
      rows: weakest.map(c => [
        c.control_id, c.title,
        num(c.design_score, 2), num(c.implementation_score, 2), num(c.effectiveness_score, 2),
        controlRatingLabel(ratingFromScore(Number(c.effectiveness_score)).rating), fmtDate(c.last_tested_at),
      ]),
      rowTones: weakest.map(c => {
        const s = Number(c.effectiveness_score)
        return s <= 2.5 ? 'ok' : s <= 3.5 ? 'warn' : 'crit'
      }),
      empty: 'No controls assessed yet — score them in the Control Checklist',
      note: 'Effectiveness is the average of design and implementation scores. A higher score means a weaker control.',
    },
  ])
}

// ── 3. Uyğunluq (Compliance) hesabatı ───────────────────────────────────────

async function buildComplianceReport(): Promise<GeneratedReport> {
  const [obligations, counts] = await Promise.all([db.getObligations(), db.getObligationLinkCounts()])
  const by = (s: string) => obligations.filter(o => o.status === s)
  const overdue = obligations.filter(o =>
    o.next_review_date && o.status !== 'not_applicable' && new Date(o.next_review_date) < new Date())

  return head('compliance', 'Compliance Report',
    'Obligation status, control coverage and overdue reviews', [
    {
      title: 'Summary',
      metrics: [
        { label: 'Obligations', value: obligations.length },
        { label: 'Compliant', value: by('compliant').length, tone: 'ok' },
        { label: 'Non-compliant', value: by('non_compliant').length, tone: by('non_compliant').length ? 'crit' : 'ok' },
        { label: 'Under review', value: by('under_review').length, tone: 'warn' },
        { label: 'Overdue review', value: overdue.length, tone: overdue.length ? 'crit' : 'ok' },
      ],
    },
    {
      title: 'Obligation register',
      columns: ['Code', 'Obligation', 'Status', 'Criticality', 'Owner', 'Controls', 'Next review'],
      rows: obligations.map(o => [
        o.obligation_code ?? '—', o.title, obligationStatusLabel(o.status),
        levelLabel(o.criticality), o.responsible_party ?? '—',
        counts[o.id]?.controls ?? 0, fmtDate(o.next_review_date),
      ]),
      rowTones: obligations.map(o =>
        o.status === 'non_compliant' ? 'crit' : o.status === 'under_review' ? 'warn' : 'ok'),
      empty: 'No obligations',
      note: 'Controls = number of controls linked to the obligation. 0 means the obligation has no control.',
    },
  ])
}

// ── 4. İnsident hesabatı ────────────────────────────────────────────────────

async function buildIncidentReport(): Promise<GeneratedReport> {
  const incidents = await db.getIncidents()
  const open = incidents.filter(OPEN_INCIDENT)
  const critical = open.filter(i => i.severity === 'critical')
  const high = open.filter(i => i.severity === 'high')

  const bySeverity = ['critical', 'high', 'medium', 'low'].map(sev => {
    const all = incidents.filter(i => i.severity === sev)
    return [levelLabel(sev), all.length, all.filter(OPEN_INCIDENT).length, all.length - all.filter(OPEN_INCIDENT).length]
  })

  return head('incidents', 'Incident Report',
    'Open incidents, severity breakdown and resolution status', [
    {
      title: 'Summary',
      metrics: [
        { label: 'Total', value: incidents.length },
        { label: 'Open', value: open.length, tone: open.length ? 'warn' : 'ok' },
        { label: 'Very High (open)', value: critical.length, tone: critical.length ? 'crit' : 'ok' },
        { label: 'High (open)', value: high.length, tone: high.length ? 'warn' : 'ok' },
        { label: 'Closure rate', value: pct(incidents.length - open.length, incidents.length) },
      ],
    },
    {
      title: 'By severity',
      columns: ['Severity', 'Total', 'Open', 'Closed'],
      rows: bySeverity,
      empty: 'No incidents',
    },
    {
      title: 'Open incidents',
      columns: ['Title', 'Severity', 'Status', 'Stage', 'Owner', 'Opened'],
      rows: open.map(i => [
        i.title, levelLabel(i.severity), incidentStatusLabel(i.status),
        workflowStageLabel(i.workflow_stage),
        i.assigned_name ?? '—', fmtDate(i.created_at),
      ]),
      rowTones: open.map(i => i.severity === 'critical' ? 'crit' : i.severity === 'high' ? 'warn' : 'neutral'),
      empty: 'No open incidents',
    },
  ])
}

// ── 5. Rəhbərlik üçün icmal ─────────────────────────────────────────────────

async function buildExecutiveReport(): Promise<GeneratedReport> {
  const [risks, incidents, controls, obligations, kris] = await Promise.all([
    db.getRisks(), db.getIncidents(), db.getControls(), db.getObligations(), dbExt.getKRIItems(),
  ])

  // Açıq risk tərifi bütün app-da eynidir — visibility.ts tək mənbədir.
  const openRisks = risks.filter(isOpenRisk)
  const highRisks = openRisks.filter(r => r.level === 'critical' || r.level === 'high')
  const openIncidents = incidents.filter(OPEN_INCIDENT)
  const scored = controls.filter((c: Control) => c.effectiveness_score != null)
  const avgEff = scored.length
    ? scored.reduce((s, c) => s + Number(c.effectiveness_score), 0) / scored.length : null
  const breach = kris.filter(k => k.appetite_breach || k.current_status === 'red')
  const nonCompliant = obligations.filter(o => o.status === 'non_compliant')

  const attention: (string | number)[][] = []
  const tones: Tone[] = []
  if (breach.length)        { attention.push(['Risk appetite', `${breach.length} indicator(s) in breach`, 'Risk Appetite']); tones.push('crit') }
  if (nonCompliant.length)  { attention.push(['Compliance', `${nonCompliant.length} obligation(s) non-compliant`, 'Compliance']); tones.push('crit') }
  if (highRisks.length)     { attention.push(['Risk register', `${highRisks.length} open high/very high risk(s)`, 'Risk Register']); tones.push('warn') }
  if (openIncidents.length) { attention.push(['Incidents', `${openIncidents.length} open incident(s)`, 'Incidents']); tones.push('warn') }
  if (avgEff !== null && avgEff > 3.5) { attention.push(['Controls', `Avg. effectiveness ${avgEff.toFixed(2)} — weak`, 'Control Library']); tones.push('crit') }

  return head('executive', 'Executive Summary',
    'One-page status compiled from every module', [
    {
      title: 'Key indicators',
      metrics: [
        { label: 'Open risks', value: openRisks.length },
        { label: 'High/very high risks', value: highRisks.length, tone: highRisks.length ? 'crit' : 'ok' },
        { label: 'Open incidents', value: openIncidents.length, tone: openIncidents.length ? 'warn' : 'ok' },
        { label: 'Controls', value: controls.length },
        { label: 'Avg. effectiveness', value: avgEff === null ? '—' : avgEff.toFixed(2),
          tone: avgEff === null ? 'neutral' : avgEff <= 2.5 ? 'ok' : avgEff <= 3.5 ? 'warn' : 'crit' },
        { label: 'Appetite breaches', value: breach.length, tone: breach.length ? 'crit' : 'ok' },
      ],
    },
    {
      title: 'Needs attention',
      columns: ['Area', 'Status', 'Module'],
      rows: attention,
      rowTones: tones,
      empty: 'Nothing needs attention',
    },
    {
      title: 'High and very high risks',
      columns: ['Code', 'Risk', 'Category', 'Level', 'Status', 'Owner'],
      rows: highRisks.map(r => [
        r.risk_code ?? '—', r.title,
        r.category ? (CATEGORY_LABELS[r.category] ?? r.category) : '—',
        levelLabel(r.level), riskStatusLabel(r.status), r.owner_name ?? '—',
      ]),
      rowTones: highRisks.map(r => r.level === 'critical' ? 'crit' : 'warn'),
      empty: 'No open high or very high risks',
    },
  ])
}

// ── Reyestr ─────────────────────────────────────────────────────────────────

export const REPORT_DEFINITIONS: ReportDefinition[] = [
  {
    id: 'executive',
    name: 'Executive Summary',
    description: 'One-page summary of risks, incidents, controls and compliance.',
    sources: ['Risk Register', 'Incidents', 'Control Library', 'Compliance', 'Risk Appetite'],
    build: buildExecutiveReport,
  },
  {
    id: 'ras',
    name: 'Risk Appetite Report',
    description: 'RAS indicators, limit breaches and the warning zone.',
    sources: ['Risk Appetite', 'Monitoring'],
    build: buildRasReport,
  },
  {
    id: 'controls',
    name: 'Control Effectiveness Report',
    description: 'Design and implementation scores, pass rate by framework, weakest controls.',
    sources: ['Control Library', 'Control Checklist'],
    build: buildControlReport,
  },
  {
    id: 'compliance',
    name: 'Compliance Report',
    description: 'Obligation status, control coverage and overdue reviews.',
    sources: ['Compliance', 'Control Library'],
    build: buildComplianceReport,
  },
  {
    id: 'incidents',
    name: 'Incident Report',
    description: 'Open incidents, severity breakdown and closure rate.',
    sources: ['Incidents'],
    build: buildIncidentReport,
  },
]

export function reportToCsv(report: GeneratedReport): string {
  const esc = (v: string | number) => {
    const s = String(v ?? '')
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines: string[] = [esc(report.title), esc(report.subtitle), esc(`Generated: ${new Date(report.generatedAt).toLocaleString('en-GB')}`), '']
  for (const sec of report.sections) {
    lines.push(esc(sec.title))
    if (sec.metrics?.length) {
      lines.push(sec.metrics.map(m => esc(m.label)).join(','))
      lines.push(sec.metrics.map(m => esc(m.value)).join(','))
    }
    if (sec.columns?.length) {
      lines.push(sec.columns.map(esc).join(','))
      for (const row of sec.rows ?? []) lines.push(row.map(esc).join(','))
    }
    if (sec.note) lines.push(esc(sec.note))
    lines.push('')
  }
  return lines.join('\n')
}
