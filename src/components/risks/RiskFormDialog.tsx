'use client'

import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Sliders, FileText } from 'lucide-react'
import type { Risk, OrgUnit, UserProfile, UserRole, Control, RiskTrigger } from '@/types'
import { RISK_CATEGORIES, type RiskCategory } from '@/lib/risk-categories'
import { RISK_STATUSES, RISK_STATUS_VALUES, type RiskStatus } from '@/lib/risk-status'
import { MOCK_USERS } from '@/lib/seed-data'
import { db, getCurrentProfile } from '@/lib/db'
import { resolveOwnerFromUnit } from '@/lib/org'
import { orgUnitCode, generateRiskCode } from '@/lib/risk-id'
import { validateRiskConsistency } from '@/lib/risk-logic'
import { cn } from '@/lib/utils'
import { can } from '@/lib/permissions'
import {
  calculateInherentLevel,
  evaluateControlActivity,
  aggregateControlEffectiveness,
  calculateResidualLevel,
  calculateRiskGap,
  applyMaxImpactRule,
  isTreatmentAllowed,
  type TreatmentStrategy
} from '@/lib/rcsa'
import {
  IMPACT_DOMAINS,
  riskImpacts,
  LIKELIHOOD_OPTIONS,
  CONTROL_RATING_INFO,
  TREATMENT_OPTIONS,
  residualLevelWord,
  inherentLevelWord,
  computeDueDate
} from '@/lib/rcsa-methodology'
import { RcsaDropdown } from './RcsaDropdown'
import { OverallImpact } from './OverallImpact'
import { TriggersEditor } from './TriggersEditor'
import { ControlEffectivenessAssessment } from './ControlEffectivenessAssessment'
import { ExecutiveApprovalModal } from './ExecutiveApprovalModal'

const schema = z.object({
  title: z.string().min(5, 'Title must be at least 5 characters'),
  description: z.string().min(10, 'Description required'),
  category: z.enum(RISK_CATEGORIES.map((c) => c.value) as [RiskCategory, ...RiskCategory[]]),
  level: z.enum(['minimal', 'low', 'medium', 'high', 'critical']),
  status: z.enum(RISK_STATUS_VALUES as [RiskStatus, ...RiskStatus[]]),
  owner_id: z.string().optional(),
  due_date: z.string().optional(),
  likelihood: z.number().min(1).max(5),
  impact: z.number().min(1).max(5),
  mitigation: z.string().optional(),
  treatment_plan: z.string().optional(),
  
  // RCSA Fields
  sub_category: z.string().optional(),
  owner_dept: z.string().optional(),
  owner_role: z.string().optional(),
  notes: z.string().optional(),
  implementation_date: z.string().optional(),
  confidentiality: z.number().min(1).max(5),
  integrity: z.number().min(1).max(5),
  availability: z.number().min(1).max(5),
  operational_impact: z.number().min(1).max(5),
  financial_impact: z.number().min(1).max(5),
  reputation_impact: z.number().min(1).max(5),
  compliance_impact: z.number().min(1).max(5),
  strategy_impact: z.number().min(1).max(5),
  target_residual_risk: z.string().optional(),
}).superRefine((data, ctx) => {
  // Mitigation plan is mandatory when the treatment strategy is "mitigate" (Mitigate)
  if (data.mitigation === 'mitigate' && !data.treatment_plan?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['treatment_plan'],
      message: 'When Mitigate is selected, the Mitigation plan is required',
    })
  }
})

type FormValues = z.infer<typeof schema>

interface Props {
  risk: Risk | null
  onClose: () => void
  onSave: (risk: Risk) => void
}

export function RiskFormDialog({ risk, onClose, onSave }: Props) {
  const isEdit = !!risk
  const [activeTab, setActiveTab] = useState<'general' | 'rcsa'>('general')
  const [departments, setDepartments] = useState<OrgUnit[]>([])
  const [profiles, setProfiles] = useState<UserProfile[]>(MOCK_USERS)
  const [currentRole, setCurrentRole] = useState<UserRole>('admin')
  const [currentName, setCurrentName] = useState<string>('')
  const [currentId, setCurrentId] = useState<string>('')
  const [triggers, setTriggers] = useState<RiskTrigger[]>(risk?.triggers ?? [])
  const [controlsLib, setControlsLib] = useState<Control[]>([])
  const dueTouched = useRef(false)

  // Executive-director approval for a treatment forbidden by the matrix
  const [approval, setApproval] = useState<{ approved: boolean; note?: string; by?: string; at?: string }>({
    approved: risk?.treatment_approved ?? false,
    note: risk?.treatment_approval_note,
    by: risk?.treatment_approved_by,
    at: risk?.treatment_approved_at,
  })
  const [pendingStrategy, setPendingStrategy] = useState<TreatmentStrategy | null>(null)
  // GRC qaydası: bütün təsdiqlər yalnız super_admin-dədir (approve capability = 100)
  const canApprove = can({ role: currentRole }, 'approve')

  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: risk
      ? {
          title: risk.title,
          description: risk.description,
          category: risk.category,
          level: risk.level,
          status: risk.status,
          owner_id: risk.owner_id || '',
          due_date: risk.due_date ?? '',
          likelihood: risk.likelihood,
          impact: risk.impact,
          mitigation: risk.mitigation ?? '',
          treatment_plan: risk.treatment_plan ?? '',
          sub_category: risk.sub_category || '',
          owner_dept: risk.owner_dept || '',
          owner_role: risk.owner_role || '',
          notes: risk.notes || '',
          implementation_date: risk.implementation_date || '',
          confidentiality: risk.confidentiality || 1,
          integrity: risk.integrity || 1,
          availability: risk.availability || 1,
          operational_impact: riskImpacts(risk).operational || 1,
          financial_impact: risk.financial_impact || 1,
          reputation_impact: risk.reputation_impact || 1,
          compliance_impact: risk.compliance_impact || 1,
          strategy_impact: risk.strategy_impact || 1,
          target_residual_risk: risk.target_residual_risk || 'low',
        }
      : {
          category: 'operational',
          level: 'medium',
          status: 'open',
          likelihood: 2,
          impact: 1,
          confidentiality: 1,
          integrity: 1,
          availability: 1,
          operational_impact: 1,
          financial_impact: 1,
          reputation_impact: 1,
          compliance_impact: 1,
          strategy_impact: 1,
          target_residual_risk: 'low',
        },
  })

  // Watch RCSA values for live calculation
  const likelihood = watch('likelihood')

  // Final impact = maximum watermark across all Excel impact dimensions
  const computedImpact = Math.max(1, ...IMPACT_DOMAINS.map((d) => watch(d.field as any) || 1))

  // Inherent level from the 5x5 matrix + Excel special rule (impact=5 → at least Orta)
  const computedLevel = applyMaxImpactRule(calculateInherentLevel(likelihood, computedImpact), computedImpact)

  // Control effectiveness is now aggregated from per-control assessments under triggers
  const effEval = aggregateControlEffectiveness(triggers)
  const residualLevel = calculateResidualLevel(computedLevel, effEval.rating)
  const consistencyIssues = validateRiskConsistency(triggers, computedLevel)

  useEffect(() => {
    setValue('impact', computedImpact)
    setValue('level', computedLevel)
  }, [computedImpact, computedLevel, setValue])

  // Reset the manual-edit guard whenever the dialog opens for a different risk
  useEffect(() => {
    dueTouched.current = false
  }, [risk?.id])

  // SLA: auto-suggest due date from residual level unless the user edited it manually
  const createdISO = risk?.created_at
  useEffect(() => {
    if (dueTouched.current) return
    setValue('due_date', computeDueDate(residualLevel, createdISO))
  }, [residualLevel, createdISO, setValue])

  // Load org structure (departments only) + profiles for owner auto-fill
  useEffect(() => {
    let active = true
    async function load() {
      const [units, people, controls, me] = await Promise.all([db.getOrgUnits(), db.getProfiles(), db.getControls(), getCurrentProfile()])
      if (!active) return
      setDepartments(units.filter((u: OrgUnit) => u.type === 'department'))
      setControlsLib(controls)
      if (people.length > 0) setProfiles(people)
      // Current user drives role-gating (treatment approval) and approver name
      const current = me ?? (people.length > 0 ? people[0] : null)
      if (current) {
        setCurrentRole(current.role)
        setCurrentName(current.full_name)
        setCurrentId(current.id)
      }
    }
    load()
    return () => { active = false }
  }, [])

  // When a department is picked, auto-fill Risk Owner + role + department name
  const handleDepartmentChange = (unitId: string) => {
    const unit = departments.find(u => u.id === unitId)
    const resolved = resolveOwnerFromUnit(unit, profiles)
    setValue('owner_dept', resolved.owner_dept)
    setValue('owner_role', resolved.owner_role)
    setValue('owner_id', resolved.owner_id)
  }

  // Match the saved department name back to a unit id for the select value
  const selectedDeptId = departments.find(u => u.name === watch('owner_dept'))?.id ?? ''

  const onSubmit = async (values: FormValues) => {
    const owner = profiles.find(u => u.id === values.owner_id)

    // Aggregate effectiveness from per-control assessments under triggers
    const evalResult = aggregateControlEffectiveness(triggers)
    const inherent = calculateInherentLevel(values.likelihood, values.impact)

    // Department-based unique Risk ID (only generated once, for new risks)
    let riskCode = risk?.risk_code
    if (!riskCode) {
      const dept = departments.find(u => u.name === values.owner_dept)
      const existing = await db.getRisks()
      riskCode = generateRiskCode(orgUnitCode(dept), existing)
    }

    // Persist computed degree onto each control activity for display
    const savedTriggers: RiskTrigger[] = triggers.map(t => ({
      ...t,
      controls: t.controls.map(c => {
        const e = evaluateControlActivity(c)
        return { ...c, score: e.score, rating: e.rating }
      }),
    }))

    const saved: Risk = {
      id: risk?.id ?? `r-${Date.now()}`,
      risk_code: riskCode,
      org_id: 'org1',
      ...values,
      // One operational category now: keep the legacy split columns in step with it
      hse_impact: values.operational_impact,
      business_process_impact: values.operational_impact,
      // Status axını yalnız risk komandası (risk_manager+) idarə edir;
      // adi əməkdaş formadan da statusu dəyişə bilməz — yeni risk 'open' başlayır
      status: can({ role: currentRole }, 'edit') ? values.status : (risk?.status ?? 'open'),
      triggers: savedTriggers,
      owner_name: owner?.full_name,
      control_design: Math.round(evalResult.designAvg),
      control_implementation: Math.round(evalResult.implementationAvg),
      control_effectiveness: evalResult.rating as any,
      residual_level: calculateResidualLevel(inherent, evalResult.rating),
      treatment_approved: approval.approved,
      treatment_approval_note: approval.note,
      treatment_approved_by: approval.by,
      treatment_approved_at: approval.at,
      // Maker-checker: yeni risk YALNIZ super_admin yaradıbsa dərhal approved,
      // başqası yaradıbsa pending (super_admin təsdiqini gözləyir).
      // Redaktədə mövcud dəyər saxlanılır. DB trigger-i də bunu məcbur edir (phase48).
      approval_status: risk?.approval_status ?? (can({ role: currentRole }, 'approve') ? 'approved' : 'pending'),
      // Yaradan — redaktədə orijinal yaradan saxlanılır; hər user öz yaratdığını görür
      created_by: risk?.created_by ?? (currentId || undefined),
      created_by_name: risk?.created_by_name ?? (currentName || undefined),
      created_at: risk?.created_at ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    onSave(saved)
  }

  const inputClass = cn(
    'w-full px-3 py-2 rounded-xl text-xs outline-none transition-colors bg-transparent border',
    'focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500'
  )
  const sty = { background: 'var(--muted)', borderColor: 'var(--border)', color: 'var(--foreground)' }

  const scoreColor =
    likelihood * computedImpact >= 16 ? 'text-red-500 bg-red-500/10 border-red-500/20' :
    likelihood * computedImpact >= 9  ? 'text-orange-500 bg-orange-500/10 border-orange-500/20' :
    likelihood * computedImpact >= 4  ? 'text-yellow-500 bg-yellow-500/10 border-yellow-500/20' : 'text-green-500 bg-green-500/10 border-green-500/20'

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          onClick={onClose}
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2 }}
          className="relative w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
          style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: 'var(--border)' }}>
            <div>
              <h2 className="text-base font-semibold" style={{ color: 'var(--foreground)' }}>
                {isEdit ? 'Edit Risk Profile' : 'Register New Risk'}
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--muted-fg)' }}>
                Document risk properties and assess inherent risk levels.
              </p>
            </div>
            <button onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10">
              <X className="w-4 h-4" style={{ color: 'var(--muted-fg)' }} />
            </button>
          </div>

          {/* Navigation Tabs */}
          <div className="flex border-b px-6 gap-4 text-xs font-semibold" style={{ borderColor: 'var(--border)' }}>
            <button
              onClick={() => setActiveTab('general')}
              className={cn('py-3 border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer', {
                'border-sky-500 text-sky-500': activeTab === 'general',
                'border-transparent text-slate-400 hover:text-slate-300': activeTab !== 'general',
              })}
            >
              <FileText className="w-3.5 h-3.5" /> General Details
            </button>
            <button
              onClick={() => setActiveTab('rcsa')}
              className={cn('py-3 border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer', {
                'border-sky-500 text-sky-500': activeTab === 'rcsa',
                'border-transparent text-slate-400 hover:text-slate-300': activeTab !== 'rcsa',
              })}
            >
              <Sliders className="w-3.5 h-3.5" /> RCSA Assessment Matrix
            </button>
          </div>

          {/* Body */}
          <div className="overflow-y-auto flex-1 p-6">
            <form id="risk-form" onSubmit={handleSubmit(onSubmit, () => setActiveTab('general'))} className="space-y-4">
              
              {activeTab === 'general' ? (
                <div className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--foreground)' }}>Risk Title *</label>
                    <input {...register('title')} placeholder="e.g. SQL Injection in Customer Portal"
                      className={inputClass} style={sty} />
                    {errors.title && <p className="text-xs text-red-500 mt-1">{errors.title.message}</p>}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--foreground)' }}>Description *</label>
                    <textarea {...register('description')} rows={3} placeholder="Describe the risk scenario, vulnerabilities, and potential triggers…"
                      className={cn(inputClass, 'resize-none')} style={sty} />
                    {errors.description && <p className="text-xs text-red-500 mt-1">{errors.description.message}</p>}
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--foreground)' }}>Category</label>
                      <select {...register('category')} className={inputClass} style={sty}>
                        {RISK_CATEGORIES.map(c => (
                          <option key={c.value} value={c.value}>{c.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--foreground)' }}>Sub-Category</label>
                      <input {...register('sub_category')} placeholder="e.g. Medical security process" className={inputClass} style={sty} />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--foreground)' }}>Owner Department</label>
                      <select
                        value={selectedDeptId}
                        onChange={(e) => handleDepartmentChange(e.target.value)}
                        className={inputClass}
                        style={sty}
                      >
                        <option value="">Select department…</option>
                        {departments.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--foreground)' }}>Risk Owner</label>
                      <select {...register('owner_id')} className={inputClass} style={sty}>
                        <option value="">Unassigned</option>
                        {profiles.map(u => <option key={u.id} value={u.id}>{u.full_name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--foreground)' }}>Owner Job Role</label>
                      <input {...register('owner_role')} placeholder="e.g. SecOps Lead" className={inputClass} style={sty} />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--foreground)' }}>Status</label>
                      <select {...register('status')} className={inputClass} style={sty}>
                        {RISK_STATUSES.map(s => (
                          <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--foreground)' }}>
                        Due Date <span className="text-[9px] font-normal text-slate-500">(SLA: automatic from residual level)</span>
                      </label>
                      <input type="date" {...register('due_date')} onInput={() => { dueTouched.current = true }}
                        className={inputClass} style={sty} />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--foreground)' }}>Notes</label>
                    <textarea {...register('notes')} rows={2} placeholder="Additional notes, review details, audit references…"
                      className={cn(inputClass, 'resize-none')} style={sty} />
                  </div>

                  {/* Triggers → Controls (feeds RCSA control effectiveness) */}
                  <div className="pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                    <TriggersEditor triggers={triggers} onChange={setTriggers} library={controlsLib} />
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Visual computation dashboard */}
                  <div className={cn('p-4 rounded-xl border flex items-center justify-between transition-colors', scoreColor)}>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider">Inherent Score (Probability × Final Impact)</p>
                      <p className="text-xl font-black mt-0.5">{likelihood} × {computedImpact} = {likelihood * computedImpact}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wider">Matrix Rating</p>
                      <p className="text-lg font-black uppercase mt-0.5">{inherentLevelWord(computedLevel)}</p>
                    </div>
                  </div>

                  {/* Residual result — shown at the top, under the inherent risk */}
                  <div className="p-3 rounded-xl border border-sky-500/20 bg-sky-500/5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-slate-300">Calculated Residual Risk</p>
                      <p className="text-[10px] text-slate-500 mt-0.5">Inherent ({inherentLevelWord(computedLevel)}) × Control ({CONTROL_RATING_INFO[effEval.rating].label})</p>
                    </div>
                    <span className="text-base font-black text-sky-400 uppercase">{residualLevelWord(residualLevel)}</span>
                  </div>

                  {/* 1. Impact domains (Excel "Impact Scale" — 8 dimensions, compact dropdowns) */}
                  <div className="space-y-3">
                    <h4 className="text-[11px] font-bold text-sky-400 uppercase tracking-wide border-b pb-1" style={{ borderColor: 'var(--border)' }}>1. Impact categories</h4>
                    <div className="grid grid-cols-2 gap-3">
                      {IMPACT_DOMAINS.map((d) => (
                        <RcsaDropdown
                          key={d.key}
                          label={d.group ? `${d.group} · ${d.label}` : d.label}
                          value={watch(d.field as any) || 1}
                          options={d.options}
                          onChange={(v) => setValue(d.field as any, v)}
                        />
                      ))}
                    </div>
                    <OverallImpact impacts={Object.fromEntries(IMPACT_DOMAINS.map((d) => [d.key, watch(d.field as any)]))} />
                  </div>

                  {/* 2. Probability */}
                  <div className="space-y-3">
                    <h4 className="text-[11px] font-bold text-sky-400 uppercase tracking-wide border-b pb-1" style={{ borderColor: 'var(--border)' }}>2. Probability</h4>
                    <RcsaDropdown
                      label="Probability"
                      value={likelihood || 1}
                      options={LIKELIHOOD_OPTIONS}
                      onChange={(v) => setValue('likelihood', v)}
                    />
                  </div>

                  {/* 4. Control Effectiveness — assess each trigger's control(s) on the 6 sub-criteria */}
                  <div className="space-y-3">
                    <h4 className="text-[11px] font-bold text-sky-400 uppercase tracking-wide border-b pb-1" style={{ borderColor: 'var(--border)' }}>3. Control Effectiveness (6 indicators + radar)</h4>
                    <ControlEffectivenessAssessment triggers={triggers} onChange={setTriggers} />

                    {/* Consistency warnings */}
                    {consistencyIssues.length > 0 && (
                      <div className="space-y-1">
                        {consistencyIssues.map((iss) => (
                          <p key={iss.message} className={`text-[10px] ${iss.severity === 'warning' ? 'text-amber-400' : 'text-slate-400'}`}>
                            • {iss.message}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Target Residual Risk & Appetite check */}
                  <div className="space-y-3">
                    <h4 className="text-[11px] font-bold text-sky-400 uppercase tracking-wide border-b pb-1" style={{ borderColor: 'var(--border)' }}>4. Target residual risk & Appetite check</h4>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 mb-1.5">Target Residual Risk</label>
                        <select {...register('target_residual_risk')} className={inputClass} style={sty}>
                          <option value="minimal">Minimal</option>
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                          <option value="critical">Very High</option>
                        </select>
                      </div>

                      {(() => {
                        const gapVal = calculateRiskGap(residualLevel, watch('target_residual_risk'))
                        const isOver = gapVal.gap > 0
                        return (
                          <div className={`p-3 rounded-xl border flex items-center justify-between text-xs self-end ${
                            isOver ? 'bg-red-500/10 border-red-500/20 text-red-400' : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                          }`}>
                            <div>
                              <p className="font-bold">Risk Appetite Gap:</p>
                              <p className="text-[10px] text-slate-400 mt-0.5">{gapVal.text}</p>
                            </div>
                            <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                              isOver ? 'bg-red-500/20 border border-red-500/20' : 'bg-emerald-500/20 border border-emerald-500/20'
                            }`}>
                              {isOver ? 'Exceeds' : 'On Target'}
                            </span>
                          </div>
                        )
                      })()}
                    </div>
                  </div>

                  {/* Risk Treatment Plan — gated by inherent risk level (Excel matrix) */}
                  <div className="space-y-3">
                    <h4 className="text-[11px] font-bold text-sky-400 uppercase tracking-wide border-b pb-1" style={{ borderColor: 'var(--border)' }}>5. Risk Treatment Plan</h4>
                    <p className="text-[10px] text-slate-500 leading-snug">
                      Permitted strategies are determined by the inherent risk level (<strong className="text-slate-300">{inherentLevelWord(computedLevel)}</strong>). A forbidden (×) choice requires executive director approval.
                    </p>
                    {(() => {
                      const selected = watch('mitigation')
                      return (
                        <div className="grid grid-cols-2 gap-2">
                          {TREATMENT_OPTIONS.map((o) => {
                            const value = o.value as TreatmentStrategy
                            const allowed = isTreatmentAllowed(computedLevel, value)
                            const isActive = selected === value
                            const showApproved = isActive && !allowed && approval.approved
                            return (
                              <button
                                key={o.value}
                                type="button"
                                onClick={() => {
                                  if (allowed) {
                                    setValue('mitigation', value)
                                    setApproval({ approved: false })
                                  } else {
                                    setPendingStrategy(value)
                                  }
                                }}
                                className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                                  isActive ? 'bg-sky-500/15 border-sky-500'
                                  : allowed ? 'border-white/10 hover:border-white/20'
                                  : 'border-amber-500/30 hover:border-amber-500/50'
                                }`}>
                                <div className="flex items-center justify-between gap-1">
                                  <p className="text-[11px] font-bold" style={{ color: 'var(--foreground)' }}>{o.label}</p>
                                  {!allowed && <span className="text-[9px] font-bold text-amber-400 shrink-0">× approval</span>}
                                </div>
                                <p className="text-[10px] text-slate-500 leading-snug mt-0.5">{o.desc}</p>
                                {showApproved && (
                                  <p className="text-[9px] text-emerald-400 mt-1 leading-snug">
                                    ✓ Executive director approved{approval.by ? `: ${approval.by}` : ''}{approval.note ? ` — ${approval.note}` : ''}
                                  </p>
                                )}
                              </button>
                            )
                          })}
                        </div>
                      )
                    })()}
                    {watch('mitigation') === 'mitigate' && (
                      <label className="block text-[11px] font-bold text-sky-400 mt-1">
                        Mitigation plan (treatment measure) <span className="text-red-400">*</span>
                      </label>
                    )}
                    <textarea {...register('treatment_plan')} rows={2}
                      placeholder={watch('mitigation') === 'mitigate'
                        ? 'Mitigation plan: remediation controls, technical fixes, SLA terms… (required)'
                        : 'Treatment plan: remediation controls, technical fixes, SLA terms…'}
                      className={cn(inputClass, 'resize-none')} style={sty} />
                    {errors.treatment_plan && (
                      <p className="text-[11px] text-red-500 mt-1">{errors.treatment_plan.message}</p>
                    )}
                  </div>
                </div>
              )}

            </form>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t" style={{ borderColor: 'var(--border)' }}>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
              style={{ color: 'var(--muted-fg)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="risk-form"
              className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 transition-all shadow-lg shadow-sky-500/20"
            >
              {isEdit ? 'Save Changes' : 'Create Risk'}
            </button>
          </div>
        </motion.div>

        {pendingStrategy && (
          <ExecutiveApprovalModal
            strategyLabel={TREATMENT_OPTIONS.find((o) => o.value === pendingStrategy)?.label ?? pendingStrategy}
            levelWord={inherentLevelWord(computedLevel)}
            canApprove={canApprove}
            onApprove={(note) => {
              setValue('mitigation', pendingStrategy)
              setApproval({ approved: true, note, by: currentName || currentRole, at: new Date().toISOString() })
              setPendingStrategy(null)
            }}
            onClose={() => setPendingStrategy(null)}
          />
        )}
      </div>
    </AnimatePresence>
  )
}

