'use client'

import {
  MOCK_RISKS, MOCK_INCIDENTS, MOCK_CONTROLS, MOCK_AUDITS,
  MOCK_FINDINGS, MOCK_VENDORS, MOCK_ACTIVITIES,
  MOCK_USERS, SEED_ORG_UNITS, MOCK_REGULATORY_CHANGES
} from './seed-data'
import type {
  Risk, Incident, Control, Audit, AuditFinding, Vendor, Activity, DashboardStats,
  JiraConfig, JiraActivity, JiraComment, GRCIntakeItem, OrgUnit, UserProfile, UserRole, Organization, AccessException,
  ComplianceObligation, ObligationAuditLog, RegulatoryChange, InterestedParty, Process,
  AppetiteEntry, FinancialRisk, StressTest, WhistleblowReport, ComplianceAssessment, ComplianceAssessmentHistory
} from '@/types'
import { RISK_CATEGORIES, normalizeCategory } from './risk-categories'
import { normalizeStatus, ACTIVE_STATUSES } from './risk-status'

// Helper to get items from localStorage
function getLocalItem<T>(key: string, defaultValue: T): T {
  if (typeof window === 'undefined') return defaultValue
  const stored = localStorage.getItem(`riskshield_${key}`)
  if (!stored) {
    localStorage.setItem(`riskshield_${key}`, JSON.stringify(defaultValue))
    return defaultValue
  }
  try {
    return JSON.parse(stored) as T
  } catch {
    return defaultValue
  }
}

// Helper to save items to localStorage
function setLocalItem<T>(key: string, value: T) {
  if (typeof window === 'undefined') return
  localStorage.setItem(`riskshield_${key}`, JSON.stringify(value))
}
export function isUUID(str?: string): boolean {
  if (!str) return false
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str)
}

export function ensureUUID(id?: string): string {
  if (id && isUUID(id)) return id
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0
    const v = c === 'x' ? r : (r & 0x3 | 0x8)
    return v.toString(16)
  })
}

const isSupabaseConfigured = () => {
  const configured = !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  // Köhnə "mock-session" cookie-si konfiqurasiyalı app-ı localStorage-a SALMAMALIDIR.
  // Əvvəl salırdı: brauzerdə qalmış cookie bütün getXxx-ləri mock data-ya yönləndirir,
  // getCurrentProfile() isə demo hesabı (MOCK_USERS[0]) qaytarırdı — real hesabla
  // girsən belə ekranda demo görünürdü. Proxy (lib/supabase/middleware.ts) eyni
  // qaydanı server tərəfdə artıq tətbiq edir; client də ona uyğunlaşdırılır.
  if (configured) {
    if (typeof document !== 'undefined' && document.cookie.includes('mock-session=true')) {
      document.cookie = 'mock-session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT'
    }
    return true
  }
  return false
}

// Resolve the authenticated user's org_id (Supabase mode) so writes satisfy RLS.
// Falls back to the default seed org. Mock mode keeps 'org1'. Cached per session.
const DEFAULT_ORG_ID = '00000000-0000-0000-0000-000000000001'
let _cachedOrgId: string | null = null

// Current signed-in profile (name/role) for the top nav. Mock → first mock user.
export async function getCurrentProfile(): Promise<UserProfile | null> {
  if (!isSupabaseConfigured()) return MOCK_USERS[0] ?? null
  try {
    const { createClient } = await import('./supabase/client')
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).single()
      // PGRST116 = sətir yoxdur (normal, yeni istifadəçi). Hər hansı BAŞQA xəta
      // (RLS bloku, icazə, şəbəkə) o deməkdir ki, sətir ola bilər, sadəcə oxuya
      // bilmirik — belə halda AŞAĞIDA yeni profil QURMAQ OLMAZ: əks halda app
      // auth metadata-dan saxta 'employee' profil düzəldir və bazadakı əsl
      // super_admin sətri gizli qalır (hesabların "qarışması" məhz budur).
      if (error && error.code !== 'PGRST116') {
        console.error('Supabase getCurrentProfile select error:', error)
        return null
      }
      
      const fullName = (user.user_metadata?.full_name as string) || user.email?.split('@')[0] || 'User'
      
      if (data) {
        if (!data.org_id) {
          const { error: updateErr } = await supabase.from('profiles').update({ org_id: DEFAULT_ORG_ID }).eq('id', user.id)
          if (updateErr) console.error('Supabase getCurrentProfile auto-backfill org_id error:', updateErr)
          data.org_id = DEFAULT_ORG_ID
        }
        return data as UserProfile
      } else {
        // Profile row is missing — create it dynamically in the database.
        // Rol HƏMİŞƏ 'employee' başlayır (ən aşağı rütbə) — qaldırmağı yalnız
        // super_admin edir (Settings → İstifadəçilər). Əvvəlki 'admin' default
        // təhlükəsizlik boşluğu idi.
        const newProfile: UserProfile = {
          id: user.id,
          org_id: DEFAULT_ORG_ID,
          full_name: fullName,
          email: user.email || '',
          role: 'employee',
          created_at: user.created_at || new Date().toISOString()
        }
        const { data: insertedData, error: insertErr } = await supabase
          .from('profiles')
          .insert(newProfile)
          .select()
          .single()
        
        if (insertErr) {
          // Yaddaşdakı saxta profili QAYTARMIRIQ. Əvvəl belə idi və `profiles`
          // cədvəlində `email` sütunu olmadığı üçün INSERT hər dəfə 42703 ilə
          // düşürdü — app isə heç nə deməyib uydurma 'employee' profillə
          // işləyirdi: boş dashboard, minimal sidebar, hər yenilənmədə eyni.
          console.error('Supabase getCurrentProfile auto-create profile error:', insertErr)
          return null
        }
        return insertedData as UserProfile
      }
    }
  } catch (err) {
    console.error('getCurrentProfile exception:', err)
  }
  return null
}

async function getCurrentOrgId(): Promise<string> {
  if (!isSupabaseConfigured()) return 'org1'
  if (_cachedOrgId) return _cachedOrgId
  try {
    const profile = await getCurrentProfile()
    if (profile && profile.org_id) {
      _cachedOrgId = profile.org_id
      return _cachedOrgId
    }
  } catch (err) {
    console.error('getCurrentOrgId exception:', err)
  }
  return DEFAULT_ORG_ID
}
export { getCurrentOrgId }

// Cari istifadəçinin təşkilatı — abunə statusu ilə (phase51 access gate üçün).
// FAIL-OPEN: mock rejimdə, org tapılmasa və ya xəta olsa → aktiv sayılır
// (heç kim təsadüfən kilidlənməsin; blok yalnız açıq şəkildə bitmiş abunədə).
export interface OrgAccess { active: boolean; org: Organization | null }
export async function getMyOrgAccess(): Promise<OrgAccess> {
  if (!isSupabaseConfigured()) return { active: true, org: null }
  try {
    const orgId = await getCurrentOrgId()
    const { createClient } = await import('./supabase/client')
    const supabase = createClient()
    const { data, error } = await supabase.from('organizations').select('*').eq('id', orgId).single()
    if (error || !data) return { active: true, org: null }  // fail-open
    const org = data as Organization
    const { orgIsActive } = await import('./permissions')
    return { active: orgIsActive(org), org }
  } catch (err) {
    console.error('getMyOrgAccess exception:', err)
    return { active: true, org: null }  // fail-open
  }
}

// Unified Database and LocalStorage Client
export const db = {
  // ─── RISKS ─────────────────────────────────────────────────────────────────
  async getRisks(): Promise<Risk[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('risks').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getRisks error:', error)
      if (!error && data) return (data as Risk[]).map(r => ({ ...r, category: normalizeCategory(r.category), status: normalizeStatus(r.status) }))
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    const risks = getLocalItem<Risk[]>('risks', MOCK_RISKS)
    let modified = false
    const mapped = risks.map(r => {
      // Remap legacy category (hr/legal/compliance) and status (mitigated/accepted/closed) on read
      const category = normalizeCategory(r.category)
      const status = normalizeStatus(r.status)
      if (category !== r.category || status !== r.status) modified = true

      if (!r.workflow_step) {
        modified = true
        return {
          ...r,
          category,
          status,
          workflow_step: status === 'solved' ? 'closed' : status === 'done' ? 'accepted' : 'registered',
          inherent_likelihood: r.likelihood,
          inherent_impact: r.impact,
          residual_likelihood: r.likelihood > 1 ? r.likelihood - 1 : 1,
          residual_impact: r.impact > 1 ? r.impact - 1 : 1,
          control_effectiveness: 'effective' as const,
          escalation_level: 'none' as const,
        }
      }
      return { ...r, category, status }
    })
    if (modified) {
      setLocalItem('risks', mapped)
    }
    return mapped
  },

  async saveRisk(risk: Risk): Promise<Risk> {
    const orgId = await getCurrentOrgId()
    const sanitized: Risk = {
      ...risk,
      id: ensureUUID(risk.id),
      org_id: orgId,
      owner_id: (risk.owner_id && isUUID(risk.owner_id)) ? risk.owner_id : undefined
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const existed = await this._rowExists(supabase, 'risks', sanitized.id)
      const payload: any = {
        ...sanitized,
        owner_id: sanitized.owner_id || null
      }
      delete payload.owner_name
      const { data, error } = await supabase.from('risks').upsert(payload).select().single()
      if (error) console.error('Supabase saveRisk error:', error)
      if (!error && data) {
        await this.logActivity({ action: existed ? 'updated risk' : 'created risk', entity_type: 'risk', entity_id: sanitized.id, entity_title: sanitized.title })
        return data as Risk
      }
    }
    const current = getLocalItem<Risk[]>('risks', MOCK_RISKS)
    const idx = current.findIndex(r => r.id === sanitized.id)
    if (idx >= 0) {
      current[idx] = { ...sanitized, updated_at: new Date().toISOString() }
    } else {
      current.unshift(sanitized)
    }
    setLocalItem('risks', current)
    
    // Add to activity feed
    await this.addActivity({
      id: ensureUUID(),
      org_id: sanitized.org_id,
      action: idx >= 0 ? 'updated risk' : 'created risk',
      entity_type: 'risk',
      entity_id: sanitized.id,
      entity_title: sanitized.title,
      created_at: new Date().toISOString()
    })
    
    return sanitized
  },

  async deleteRisk(id: string): Promise<boolean> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { error } = await supabase.from('risks').delete().eq('id', id)
      if (error) console.error('Supabase deleteRisk error:', error)
      if (!error) { await this.logActivity({ action: 'deleted risk', entity_type: 'risk', entity_id: id }); return true }
    }
    const current = getLocalItem<Risk[]>('risks', MOCK_RISKS)
    const filtered = current.filter(r => r.id !== id)
    setLocalItem('risks', filtered)
    await this.logActivity({ action: 'deleted risk', entity_type: 'risk', entity_id: id })
    return true
  },

  // ─── INCIDENTS ─────────────────────────────────────────────────────────────
  async getIncidents(): Promise<Incident[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('incidents').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getIncidents error:', error)
      if (!error && data) return data as Incident[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<Incident[]>('incidents', MOCK_INCIDENTS)
  },

  async saveIncident(incident: Incident): Promise<Incident> {
    const orgId = await getCurrentOrgId()
    const sanitized: Incident = {
      ...incident,
      id: ensureUUID(incident.id),
      org_id: orgId,
      assigned_to: (incident.assigned_to && isUUID(incident.assigned_to)) ? incident.assigned_to : undefined,
      reported_by: (incident.reported_by && isUUID(incident.reported_by)) ? incident.reported_by : undefined
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const payload: any = {
        ...sanitized,
        assigned_to: sanitized.assigned_to || null,
        reported_by: sanitized.reported_by || null,
        risk_id: sanitized.risk_id || null,
        control_id: sanitized.control_id || null,
        process_id: sanitized.process_id || null,
        compliance_obligation_id: sanitized.compliance_obligation_id || null,
        resolution_assignee: sanitized.resolution_assignee || null,
      }
      // Only send columns that exist in the incidents table (priority is derived, not stored)
      const dbColumns = [
        'id', 'org_id', 'title', 'description', 'severity', 'status', 'workflow_stage',
        'assigned_to', 'assigned_name', 'reported_by', 'reporter_email', 'reporter_structure',
        'occurrence_datetime', 'discovery_datetime', 'likelihood', 'impact',
        'loss_effect', 'loss_amount', 'loss_currency', 'attached_files',
        'root_cause', 'root_cause_category', 'investigation_notes', 'investigation_lead',
        'investigation_members', 'investigation_start', 'investigation_end',
        'affected_systems', 'affected_departments',
        'acknowledged_at', 'sla_due_date', 'forwarded_at', 'forwarded_to',
        'assigned_dept', 'resolution_assignee', 'resolution_assignee_name', 'ero_note',
        'risk_id', 'control_id', 'process_id',
        'reporter_person', 'risk_category', 'incident_category', 'compliance_obligation_id', 'root_cause_whys',
        'incident_control_assessment', 'clarifying_qa',
        'resolution_summary', 'corrective_actions', 'lessons_learned', 'reputation_impact',
        'incident_residual_level',
        'resolved_at', 'closed_at', 'created_at', 'updated_at',
        'jira_issue_key', 'jira_issue_status', 'jira_last_sync', 'jira_project_key',
      ]
      for (const key of Object.keys(payload)) {
        if (!dbColumns.includes(key)) delete payload[key]
      }
      const existed = await this._rowExists(supabase, 'incidents', sanitized.id)
      const { data, error } = await supabase.from('incidents').upsert(payload).select().single()
      if (error) console.error('Supabase saveIncident error:', error)
      if (!error && data) {
        await this.logActivity({ action: existed ? 'updated incident' : 'reported incident', entity_type: 'incident', entity_id: sanitized.id, entity_title: sanitized.title })
        return data as Incident
      }
    }
    const current = getLocalItem<Incident[]>('incidents', MOCK_INCIDENTS)
    const idx = current.findIndex(i => i.id === sanitized.id)
    if (idx >= 0) {
      current[idx] = { ...sanitized, updated_at: new Date().toISOString() }
    } else {
      current.unshift(sanitized)
    }
    setLocalItem('incidents', current)

    await this.addActivity({
      id: ensureUUID(),
      org_id: sanitized.org_id,
      action: idx >= 0 ? 'updated incident' : 'reported incident',
      entity_type: 'incident',
      entity_id: sanitized.id,
      entity_title: sanitized.title,
      created_at: new Date().toISOString()
    })

    return sanitized
  },

  async deleteIncident(id: string): Promise<boolean> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { error } = await supabase.from('incidents').delete().eq('id', id)
      if (!error) { await this.logActivity({ action: 'deleted incident', entity_type: 'incident', entity_id: id }); return true }
    }
    const current = getLocalItem<Incident[]>('incidents', MOCK_INCIDENTS)
    const filtered = current.filter(i => i.id !== id)
    setLocalItem('incidents', filtered)
    await this.logActivity({ action: 'deleted incident', entity_type: 'incident', entity_id: id })
    return true
  },

  // ─── COMPLIANCE CONTROLS ───────────────────────────────────────────────────
  async getControls(): Promise<Control[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('controls').select('*').order('control_id', { ascending: true })
      if (error) console.error('Supabase getControls error:', error)
      if (!error && data) return data as Control[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<Control[]>('controls', MOCK_CONTROLS)
  },

  async saveControl(control: Control): Promise<Control> {
    const orgId = await getCurrentOrgId()
    const sanitized: Control = {
      ...control,
      id: ensureUUID(control.id),
      org_id: orgId,
      reviewed_by: (control.reviewed_by && isUUID(control.reviewed_by)) ? control.reviewed_by : undefined
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const payload: any = {
        ...sanitized,
        reviewed_by: sanitized.reviewed_by || null
      }
      const existed = await this._rowExists(supabase, 'controls', sanitized.id)
      const { data, error } = await supabase.from('controls').upsert(payload).select().single()
      if (error) console.error('Supabase saveControl error:', error)
      if (!error && data) {
        await this.logActivity({ action: existed ? 'updated control' : 'created control', entity_type: 'control', entity_id: sanitized.id, entity_title: `${sanitized.control_id} - ${sanitized.title}` })
        return data as Control
      }
    }
    const current = getLocalItem<Control[]>('controls', MOCK_CONTROLS)
    const idx = current.findIndex(c => c.id === sanitized.id)
    if (idx >= 0) {
      current[idx] = { ...sanitized, reviewed_at: new Date().toISOString() }
    } else {
      current.unshift(sanitized)
    }
    setLocalItem('controls', current)

    await this.addActivity({
      id: ensureUUID(),
      org_id: sanitized.org_id,
      action: 'updated control review',
      entity_type: 'control',
      entity_id: sanitized.id,
      entity_title: `${sanitized.control_id} - ${sanitized.title}`,
      created_at: new Date().toISOString()
    })

    return sanitized
  },

  // ─── AUDITS & FINDINGS ─────────────────────────────────────────────────────
  async getAudits(): Promise<Audit[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('audits').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getAudits error:', error)
      if (!error && data) return data as Audit[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<Audit[]>('audits', MOCK_AUDITS)
  },

  async saveAudit(audit: Audit): Promise<Audit> {
    const orgId = await getCurrentOrgId()
    const sanitized: Audit = {
      ...audit,
      id: ensureUUID(audit.id),
      org_id: orgId,
      auditor_id: (audit.auditor_id && isUUID(audit.auditor_id)) ? audit.auditor_id : undefined
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const payload: any = {
        ...sanitized,
        auditor_id: sanitized.auditor_id || null
      }
      delete payload.auditor_name
      const existed = await this._rowExists(supabase, 'audits', sanitized.id)
      const { data, error } = await supabase.from('audits').upsert(payload).select().single()
      if (error) console.error('Supabase saveAudit error:', error)
      if (!error && data) {
        await this.logActivity({ action: existed ? 'updated audit' : 'created audit', entity_type: 'audit', entity_id: sanitized.id, entity_title: sanitized.title })
        return data as Audit
      }
    }
    const current = getLocalItem<Audit[]>('audits', MOCK_AUDITS)
    const idx = current.findIndex(a => a.id === sanitized.id)
    if (idx >= 0) {
      current[idx] = sanitized
    } else {
      current.unshift(sanitized)
    }
    setLocalItem('audits', current)

    await this.addActivity({
      id: ensureUUID(),
      org_id: sanitized.org_id,
      action: idx >= 0 ? 'updated audit' : 'created audit',
      entity_type: 'audit',
      entity_id: sanitized.id,
      entity_title: sanitized.title,
      created_at: new Date().toISOString()
    })

    return sanitized
  },

  async deleteAudit(id: string): Promise<boolean> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { error } = await supabase.from('audits').delete().eq('id', id)
      if (!error) { await this.logActivity({ action: 'deleted audit', entity_type: 'audit', entity_id: id }); return true }
    }
    const current = getLocalItem<Audit[]>('audits', MOCK_AUDITS)
    const filtered = current.filter(a => a.id !== id)
    setLocalItem('audits', filtered)
    await this.logActivity({ action: 'deleted audit', entity_type: 'audit', entity_id: id })
    return true
  },

  async getFindings(): Promise<AuditFinding[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('audit_findings').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getFindings error:', error)
      if (!error && data) return data as AuditFinding[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<AuditFinding[]>('findings', MOCK_FINDINGS)
  },

  async saveFinding(finding: AuditFinding): Promise<AuditFinding> {
    const sanitized = {
      ...finding,
      id: ensureUUID(finding.id),
      audit_id: ensureUUID(finding.audit_id)
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const existed = await this._rowExists(supabase, 'audit_findings', sanitized.id)
      const { data, error } = await supabase.from('audit_findings').upsert(sanitized).select().single()
      if (error) console.error('Supabase saveFinding error:', error)
      if (!error && data) {
        await this.logActivity({ action: existed ? 'updated finding' : 'created finding', entity_type: 'finding', entity_id: sanitized.id, entity_title: (sanitized as any).title ?? (sanitized as any).description })
        return data as AuditFinding
      }
    }
    const current = getLocalItem<AuditFinding[]>('findings', MOCK_FINDINGS)
    const idx = current.findIndex(f => f.id === sanitized.id)
    if (idx >= 0) {
      current[idx] = sanitized
    } else {
      current.unshift(sanitized)
    }
    setLocalItem('findings', current)
    await this.logActivity({ action: idx >= 0 ? 'updated finding' : 'created finding', entity_type: 'finding', entity_id: sanitized.id, entity_title: (sanitized as any).title ?? (sanitized as any).description })
    return sanitized
  },

  async deleteFinding(id: string): Promise<boolean> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { error } = await supabase.from('audit_findings').delete().eq('id', id)
      if (!error) { await this.logActivity({ action: 'deleted finding', entity_type: 'finding', entity_id: id }); return true }
    }
    const current = getLocalItem<AuditFinding[]>('findings', MOCK_FINDINGS)
    const filtered = current.filter(f => f.id !== id)
    setLocalItem('findings', filtered)
    await this.logActivity({ action: 'deleted finding', entity_type: 'finding', entity_id: id })
    return true
  },

  // ─── VENDORS ───────────────────────────────────────────────────────────────
  async getVendors(): Promise<Vendor[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('vendors').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getVendors error:', error)
      if (!error && data) return data as Vendor[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<Vendor[]>('vendors', MOCK_VENDORS)
  },

  async saveVendor(vendor: Vendor): Promise<Vendor> {
    const orgId = await getCurrentOrgId()
    const sanitized = {
      ...vendor,
      id: ensureUUID(vendor.id),
      org_id: orgId
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const existed = await this._rowExists(supabase, 'vendors', sanitized.id)
      const { data, error } = await supabase.from('vendors').upsert(sanitized).select().single()
      // Never fall back to localStorage here: a failed save must not look successful.
      if (error) throw error
      if (data) {
        await this.logActivity({ action: existed ? 'updated vendor profile' : 'added vendor', entity_type: 'vendor', entity_id: sanitized.id, entity_title: sanitized.name })
        return data as Vendor
      }
    }
    const current = getLocalItem<Vendor[]>('vendors', MOCK_VENDORS)
    const idx = current.findIndex(v => v.id === sanitized.id)
    if (idx >= 0) {
      current[idx] = sanitized
    } else {
      current.unshift(sanitized)
    }
    setLocalItem('vendors', current)

    await this.addActivity({
      id: ensureUUID(),
      org_id: sanitized.org_id,
      action: idx >= 0 ? 'updated vendor profile' : 'added vendor',
      entity_type: 'vendor',
      entity_id: sanitized.id,
      entity_title: sanitized.name,
      created_at: new Date().toISOString()
    })

    return sanitized
  },

  async deleteVendor(id: string): Promise<boolean> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { error } = await supabase.from('vendors').delete().eq('id', id)
      if (!error) { await this.logActivity({ action: 'deleted vendor', entity_type: 'vendor', entity_id: id }); return true }
    }
    const current = getLocalItem<Vendor[]>('vendors', MOCK_VENDORS)
    const filtered = current.filter(v => v.id !== id)
    setLocalItem('vendors', filtered)
    await this.logActivity({ action: 'deleted vendor', entity_type: 'vendor', entity_id: id })
    return true
  },

  // ─── ACTIVITIES ────────────────────────────────────────────────────────────
  async getActivities(): Promise<Activity[]> {
    // HƏMİŞƏ localStorage-dan oxu — Supabase RLS insert-i bloklayanda loglar burada qalır.
    // Supabase-dən gələnlərlə merge et (id-ə görə dedupe, created_at azalan sırala).
    // Fərq: Supabase rejimində seed MOCK_ACTIVITIES istifadə olunmur — yalnız
    // bu brauzerdə həqiqətən yazılmış loglar qalır (demo data real kimi görünməsin).
    const configured = isSupabaseConfigured()
    const local = getLocalItem<Activity[]>('activities', configured ? [] : MOCK_ACTIVITIES)
    if (configured) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('activities').select('*').order('created_at', { ascending: false })
      if (!error && data && Array.isArray(data)) {
        const merged = new Map<string, Activity>()
        for (const a of [...(data as Activity[]), ...local]) {
          if (a && a.id) merged.set(a.id, a)
        }
        return Array.from(merged.values()).sort((a, b) =>
          (b.created_at || '').localeCompare(a.created_at || ''))
      }
    }
    return local
  },

  async addActivity(activity: Activity): Promise<Activity> {
    const orgId = await getCurrentOrgId()
    const sanitized: Activity = {
      ...activity,
      id: ensureUUID(activity.id),
      org_id: orgId,
      user_id: (activity.user_id && isUUID(activity.user_id)) ? activity.user_id : undefined,
      entity_id: (activity.entity_id && isUUID(activity.entity_id)) ? activity.entity_id : undefined
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const payload: any = {
        ...sanitized,
        user_id: sanitized.user_id || null,
        entity_id: sanitized.entity_id || null
      }
      delete payload.user_name
      const { data, error } = await supabase.from('activities').insert(payload).select().single()
      if (error) console.error('Supabase addActivity error:', error)
      if (!error && data) return data as Activity
    }
    const current = getLocalItem<Activity[]>('activities', MOCK_ACTIVITIES)
    current.unshift(sanitized)
    setLocalItem('activities', current)
    return sanitized
  },

  // Audit-trail helper — cari profildən user_id/user_name-i avtomatik doldurur.
  // { action, entity_type, entity_id?, entity_title? } qəbul edir; created_at = indi.
  async logActivity(input: { action: string; entity_type: string; entity_id?: string; entity_title?: string }): Promise<void> {
    try {
      const profile = await getCurrentProfile()
      await this.addActivity({
        id: ensureUUID(),
        org_id: profile?.org_id ?? DEFAULT_ORG_ID,
        user_id: (profile?.id && isUUID(profile.id)) ? profile.id : undefined,
        user_name: profile?.full_name ?? undefined,
        action: input.action,
        entity_type: input.entity_type,
        entity_id: input.entity_id,
        entity_title: input.entity_title,
        created_at: new Date().toISOString(),
      })
    } catch (e) {
      console.error('logActivity error:', e)
    }
  },

  // Supabase-də sətir mövcuddurmu? (create vs update etiketi üçün — upsert-dən ƏVVƏL çağırılır)
  async _rowExists(supabase: any, table: string, id: string): Promise<boolean> {
    try {
      const { data } = await supabase.from(table).select('id').eq('id', id).maybeSingle()
      return !!data
    } catch {
      return false
    }
  },

  // ─── DASHBOARD STATS ───────────────────────────────────────────────────────
  async getDashboardStats(): Promise<DashboardStats> {
    // Generate dashboard stats dynamically based on the current risks, incidents, compliance controls, and vendors
    const risks = await this.getRisks()
    const incidents = await this.getIncidents()
    const controls = await this.getControls()
    const vendors = await this.getVendors()

    const openRisks = risks.filter(r => ACTIVE_STATUSES.includes(normalizeStatus(r.status)))
    const criticalRisks = openRisks.filter(r => r.level === 'critical').length
    const openIncidents = incidents.filter(i => i.status !== 'done' && i.status !== 'closed').length
    const incidentsInvestigating = incidents.filter(i => i.status === 'review_by_risk_manager' || i.status === 'root_cause_analysis').length

    const passedControls = controls.filter(c => c.status === 'pass').length
    const failingControls = controls.filter(c => c.status === 'fail').length
    const totalControls = controls.filter(c => c.status !== 'na').length
    const complianceScore = totalControls > 0 ? Math.round((passedControls / totalControls) * 100) : 100

    const activeVendors = vendors.filter(v => v.status === 'active').length
    const vendorsUnderReview = vendors.filter(v => v.status === 'under_review').length

    const riskByLevel = {
      minimal: risks.filter(r => r.level === 'minimal').length,
      low: risks.filter(r => r.level === 'low').length,
      medium: risks.filter(r => r.level === 'medium').length,
      high: risks.filter(r => r.level === 'high').length,
      critical: risks.filter(r => r.level === 'critical').length
    }

    const riskByCategory = RISK_CATEGORIES.reduce((acc, c) => {
      acc[c.value] = risks.filter(r => normalizeCategory(r.category) === c.value).length
      return acc
    }, {} as DashboardStats['risk_by_category'])

    // Real cumulative trend over the last 14 days, from created_at dates.
    // Cumulative so a risk added on a day stays counted on every following day.
    const TREND_DAYS = 14
    const buildTrend = (items: { created_at?: string }[]) => {
      const today = new Date(); today.setHours(0, 0, 0, 0)
      const series: { month: string; count: number }[] = []
      for (let i = TREND_DAYS - 1; i >= 0; i--) {
        const day = new Date(today); day.setDate(today.getDate() - i)
        const end = new Date(day); end.setDate(day.getDate() + 1)
        const count = items.filter(it => it.created_at && new Date(it.created_at).getTime() < end.getTime()).length
        series.push({ month: `${day.getDate()}/${day.getMonth() + 1}`, count })
      }
      return series
    }

    return {
      total_risks: risks.length,
      critical_risks: criticalRisks,
      open_incidents: openIncidents,
      incidents_investigating: incidentsInvestigating,
      compliance_score: complianceScore,
      controls_failing: failingControls,
      active_vendors: activeVendors,
      vendors_under_review: vendorsUnderReview,
      risk_by_level: riskByLevel,
      risk_by_category: riskByCategory,
      monthly_risks: buildTrend(risks),
      monthly_incidents: buildTrend(incidents)
    }
  },

  // ─── JIRA INTEGRATION ──────────────────────────────────────────────────────
  async getJiraConfig(): Promise<JiraConfig> {
    const defaultConfig: JiraConfig = {
      instanceUrl: '',
      email: '',
      apiToken: '',
      connected: false,
      projectMapping: { risks: 'RMK', incidents: 'SEC' },
      issueTypeMapping: { risks: 'Task', incidents: 'Bug' }
    }
    return getLocalItem<JiraConfig>('jira_config', defaultConfig)
  },

  async saveJiraConfig(config: JiraConfig): Promise<JiraConfig> {
    setLocalItem('jira_config', config)
    return config
  },

  async getJiraActivities(issueKey: string): Promise<JiraActivity[]> {
    const defaultActivities: JiraActivity[] = [
      {
        id: 'ja1',
        key: issueKey,
        action: 'Issue Created in Jira',
        actor: 'GRCell Integrator',
        created_at: new Date(Date.now() - 3600000 * 2).toISOString()
      },
      {
        id: 'ja2',
        key: issueKey,
        action: 'Assigned to Leyla Mammadova (Risk Owner)',
        actor: 'Jira Automator',
        created_at: new Date(Date.now() - 3600000 * 1.8).toISOString()
      },
      {
        id: 'ja3',
        key: issueKey,
        action: 'Transitioned status to IN PROGRESS',
        actor: 'Leyla Mammadova',
        created_at: new Date(Date.now() - 3600000 * 0.5).toISOString()
      }
    ]
    return getLocalItem<JiraActivity[]>(`jira_activities_${issueKey}`, defaultActivities)
  },

  async getJiraComments(issueKey: string): Promise<JiraComment[]> {
    const defaultComments: JiraComment[] = [
      {
        id: 'jc1',
        author: 'Jira Automator',
        content: 'Automatically linked to GRCell risk register item. Please review mitigation checklist.',
        created_at: new Date(Date.now() - 3600000 * 2).toISOString()
      },
      {
        author: 'Leyla Mammadova',
        content: 'I have started documenting the mitigation steps in the wiki page. WAF rule deployment in progress.',
        created_at: new Date(Date.now() - 3600000 * 0.5).toISOString(),
        id: 'jc2'
      }
    ]
    return getLocalItem<JiraComment[]>(`jira_comments_${issueKey}`, defaultComments)
  },

  async addJiraComment(issueKey: string, content: string, author: string): Promise<JiraComment> {
    const comments = await this.getJiraComments(issueKey)
    const newComment: JiraComment = {
      id: Math.random().toString(36).substr(2, 9),
      author,
      content,
      created_at: new Date().toISOString()
    }
    comments.push(newComment)
    setLocalItem(`jira_comments_${issueKey}`, comments)
    return newComment
  },

  async syncRiskToJira(riskId: string): Promise<Risk> {
    const risks = await this.getRisks()
    const config = await this.getJiraConfig()
    const risk = risks.find(r => r.id === riskId)
    if (!risk) throw new Error('Risk not found')

    const randomNum = Math.floor(100 + Math.random() * 900)
    const projectKey = config.projectMapping.risks || 'RMK'
    const issueKey = `${projectKey}-${randomNum}`

    risk.jira_issue_key = issueKey
    risk.jira_issue_status = 'In Progress'
    risk.jira_last_sync = new Date().toISOString()
    risk.jira_project_key = projectKey

    await this.saveRisk(risk)

    // Seed activities
    await this.getJiraActivities(issueKey)
    // Seed comments
    await this.getJiraComments(issueKey)

    // Add activity
    await this.addActivity({
      id: Math.random().toString(36).substr(2, 9),
      org_id: risk.org_id || 'org1',
      action: `synced to Jira issue ${issueKey}`,
      entity_type: 'risk',
      entity_id: risk.id,
      entity_title: risk.title,
      created_at: new Date().toISOString()
    })

    return risk
  },

  async syncIncidentToJira(incidentId: string): Promise<Incident> {
    const incidents = await this.getIncidents()
    const config = await this.getJiraConfig()
    const incident = incidents.find(i => i.id === incidentId)
    if (!incident) throw new Error('Incident not found')

    const randomNum = Math.floor(100 + Math.random() * 900)
    const projectKey = config.projectMapping.incidents || 'SEC'
    const issueKey = `${projectKey}-${randomNum}`

    incident.jira_issue_key = issueKey
    incident.jira_issue_status = 'In Progress'
    incident.jira_last_sync = new Date().toISOString()
    incident.jira_project_key = projectKey

    await this.saveIncident(incident)

    // Seed activities
    await this.getJiraActivities(issueKey)
    // Seed comments
    await this.getJiraComments(issueKey)

    // Add activity
    await this.addActivity({
      id: Math.random().toString(36).substr(2, 9),
      org_id: incident.org_id || 'org1',
      action: `escalated to Jira issue ${issueKey}`,
      entity_type: 'incident',
      entity_id: incident.id,
      entity_title: incident.title,
      created_at: new Date().toISOString()
    })

    return incident
  },

  async syncJiraIssueStatus(issueKey: string, newStatus: string): Promise<boolean> {
    // Sync risk status
    const risks = await this.getRisks()
    const risk = risks.find(r => r.jira_issue_key === issueKey)
    if (risk) {
      risk.jira_issue_status = newStatus
      risk.jira_last_sync = new Date().toISOString()
      
      // Map Jira statuses to GRCell status
      if (newStatus === 'Done' || newStatus === 'Resolved') {
        risk.status = 'done'
      } else if (newStatus === 'In Progress') {
        risk.status = 'in_progress'
      }
      
      await this.saveRisk(risk)
      
      // Add a jira activity log
      const activities = await this.getJiraActivities(issueKey)
      activities.push({
        id: Math.random().toString(36).substr(2, 9),
        key: issueKey,
        action: `Transitioned status to ${newStatus.toUpperCase()}`,
        actor: 'Jira Webhook',
        created_at: new Date().toISOString()
      })
      setLocalItem(`jira_activities_${issueKey}`, activities)
      return true
    }

    // Sync incident status
    const incidents = await this.getIncidents()
    const incident = incidents.find(i => i.jira_issue_key === issueKey)
    if (incident) {
      incident.jira_issue_status = newStatus
      incident.jira_last_sync = new Date().toISOString()
      
      // Map Jira statuses to Incident status
      if (newStatus === 'Done' || newStatus === 'Resolved') {
        incident.status = 'done'
        incident.resolved_at = new Date().toISOString()
      } else if (newStatus === 'In Progress') {
        incident.status = 'review_by_risk_manager'
      }
      
      await this.saveIncident(incident)
      
      // Add a jira activity log
      const activities = await this.getJiraActivities(issueKey)
      activities.push({
        id: Math.random().toString(36).substr(2, 9),
        key: issueKey,
        action: `Transitioned status to ${newStatus.toUpperCase()}`,
        actor: 'Jira Webhook',
        created_at: new Date().toISOString()
      })
      setLocalItem(`jira_activities_${issueKey}`, activities)
      return true
    }

    return false
  },

  // ─── COMPLIANCE OBLIGATIONS ─────────────────────────────────────────────────
  async getObligations(): Promise<ComplianceObligation[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase
        .from('compliance_obligations')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) console.error('Supabase getObligations error:', error)
      if (!error && data) return data as ComplianceObligation[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<ComplianceObligation[]>('compliance_obligations', [])
  },

  async saveObligation(item: ComplianceObligation): Promise<ComplianceObligation> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    const sanitized: ComplianceObligation = {
      ...item,
      id: ensureUUID(item.id),
      org_id: orgId,
      updated_at: now,
    }
    const existingList = await this.getObligations()
    const prior = existingList.find(o => o.id === sanitized.id) ?? null
    // Auto-generate obligation_code if missing (COMP-OBL-YYYY-NNN)
    if (!sanitized.obligation_code) {
      const year = new Date().getFullYear()
      const seq = existingList.length + 1
      sanitized.obligation_code = `COMP-OBL-${year}-${String(seq).padStart(3, '0')}`
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const payload: any = { ...sanitized }
      const dbColumns = [
        'id', 'org_id', 'obligation_code', 'title', 'description', 'compliance_condition',
        'source', 'source_type', 'obligation_type', 'source_reference', 'source_url', 'regulator',
        'accountable_owner', 'responsible_party', 'responsible_role', 'responsible_structure',
        'applicable_depts', 'evidence',
        'status', 'criticality', 'primary_risk_id', 'noncompliance_risk', 'materialized_risk_id',
        'effective_date', 'next_review_date',
        'created_at', 'updated_at'
      ]
      for (const key of Object.keys(payload)) {
        if (!dbColumns.includes(key)) delete payload[key]
      }
      const { data, error } = await supabase
        .from('compliance_obligations')
        .upsert(payload)
        .select()
        .single()
      if (error) console.error('Supabase saveObligation error:', error)
      if (!error && data) {
        await this.logObligationChange(prior, sanitized)
        return data as ComplianceObligation
      }
    }
    const current = getLocalItem<ComplianceObligation[]>('compliance_obligations', [])
    const idx = current.findIndex(i => i.id === sanitized.id)
    if (idx >= 0) {
      current[idx] = sanitized
    } else {
      current.unshift(sanitized)
    }
    setLocalItem('compliance_obligations', current)
    await this.logObligationChange(prior, sanitized)
    return sanitized
  },

  async deleteObligation(id: string): Promise<void> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      // links + audit logs are removed by ON DELETE CASCADE
      await supabase.from('compliance_obligations').delete().eq('id', id)
    }
    const current = getLocalItem<ComplianceObligation[]>('compliance_obligations', [])
    setLocalItem('compliance_obligations', current.filter(i => i.id !== id))
    // Mock mode: clean up links + audit manually (no cascade)
    setLocalItem('obligation_risk_links', getLocalItem<any[]>('obligation_risk_links', []).filter(l => l.obligation_id !== id))
    setLocalItem('obligation_control_links', getLocalItem<any[]>('obligation_control_links', []).filter(l => l.obligation_id !== id))
    setLocalItem('obligation_audit_logs', getLocalItem<ObligationAuditLog[]>('obligation_audit_logs', []).filter(l => l.obligation_id !== id))
  },

  // ── Obligation audit trail (ISO 37301 traceability) ──────────────────────────
  // Compares prior vs next and records a change entry (created / status_changed / updated).
  async logObligationChange(prior: ComplianceObligation | null, next: ComplianceObligation): Promise<void> {
    const fields: (keyof ComplianceObligation)[] = [
      'title', 'description', 'compliance_condition', 'source', 'source_type', 'obligation_type',
      'source_reference', 'source_url', 'regulator', 'accountable_owner', 'responsible_party',
      'responsible_role', 'responsible_structure', 'applicable_depts', 'evidence',
      'status', 'criticality', 'primary_risk_id', 'effective_date', 'next_review_date',
    ]
    let action = 'created'
    let oldValue: Record<string, unknown> | null = null
    let newValue: Record<string, unknown> | null = { title: next.title, status: next.status, criticality: next.criticality }
    if (prior) {
      if (prior.status !== next.status) {
        action = 'status_changed'
        oldValue = { status: prior.status }
        newValue = { status: next.status }
      } else {
        const changed = fields.filter(f => JSON.stringify((prior as any)[f] ?? null) !== JSON.stringify((next as any)[f] ?? null))
        if (changed.length === 0) return
        action = 'updated'
        oldValue = Object.fromEntries(changed.map(f => [f, (prior as any)[f] ?? null]))
        newValue = Object.fromEntries(changed.map(f => [f, (next as any)[f] ?? null]))
      }
    }
    await this.addObligationAudit({
      id: ensureUUID(),
      org_id: next.org_id,
      obligation_id: next.id,
      changed_by: (await getCurrentProfile())?.full_name ?? 'System',
      action,
      old_value: oldValue,
      new_value: newValue,
      created_at: new Date().toISOString(),
    })
  },

  async addObligationAudit(log: ObligationAuditLog): Promise<void> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { error } = await supabase.from('obligation_audit_logs').insert({
        id: log.id, org_id: log.org_id, obligation_id: log.obligation_id,
        changed_by: log.changed_by, action: log.action,
        old_value: log.old_value ?? null, new_value: log.new_value ?? null,
        created_at: log.created_at,
      })
      if (error) console.error('Supabase addObligationAudit error:', error)
      if (!error) return
    }
    const current = getLocalItem<ObligationAuditLog[]>('obligation_audit_logs', [])
    current.unshift(log)
    setLocalItem('obligation_audit_logs', current)
  },

  async getObligationAuditLog(obligationId: string): Promise<ObligationAuditLog[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase
        .from('obligation_audit_logs').select('*')
        .eq('obligation_id', obligationId)
        .order('created_at', { ascending: false })
      if (error) console.error('Supabase getObligationAuditLog error:', error)
      if (!error && data) return data as ObligationAuditLog[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<ObligationAuditLog[]>('obligation_audit_logs', [])
      .filter(l => l.obligation_id === obligationId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  },

  // ── Obligation ↔ Risk / Control links (M:N) ──────────────────────────────────
  async getObligationRiskIds(obligationId: string): Promise<string[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('obligation_risk_links').select('risk_id').eq('obligation_id', obligationId)
      if (error) console.error('Supabase getObligationRiskIds error:', error)
      if (!error && data) return (data as any[]).map(r => r.risk_id)
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<any[]>('obligation_risk_links', []).filter(l => l.obligation_id === obligationId).map(l => l.risk_id)
  },

  async setObligationRisks(obligationId: string, riskIds: string[]): Promise<void> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      await supabase.from('obligation_risk_links').delete().eq('obligation_id', obligationId)
      if (riskIds.length > 0) {
        const rows = riskIds.map(rid => ({ id: ensureUUID(), org_id: orgId, obligation_id: obligationId, risk_id: rid, created_at: now }))
        const { error } = await supabase.from('obligation_risk_links').insert(rows)
        if (error) console.error('Supabase setObligationRisks error:', error)
      }
      return
    }
    const all = getLocalItem<any[]>('obligation_risk_links', []).filter(l => l.obligation_id !== obligationId)
    riskIds.forEach(rid => all.push({ id: ensureUUID(), org_id: orgId, obligation_id: obligationId, risk_id: rid, created_at: now }))
    setLocalItem('obligation_risk_links', all)
  },

  async getObligationControlIds(obligationId: string): Promise<string[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('obligation_control_links').select('control_id').eq('obligation_id', obligationId)
      if (error) console.error('Supabase getObligationControlIds error:', error)
      if (!error && data) return (data as any[]).map(r => r.control_id)
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<any[]>('obligation_control_links', []).filter(l => l.obligation_id === obligationId).map(l => l.control_id)
  },

  async setObligationControls(obligationId: string, controlIds: string[]): Promise<void> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      await supabase.from('obligation_control_links').delete().eq('obligation_id', obligationId)
      if (controlIds.length > 0) {
        const rows = controlIds.map(cid => ({ id: ensureUUID(), org_id: orgId, obligation_id: obligationId, control_id: cid, created_at: now }))
        const { error } = await supabase.from('obligation_control_links').insert(rows)
        if (error) console.error('Supabase setObligationControls error:', error)
      }
      return
    }
    const all = getLocalItem<any[]>('obligation_control_links', []).filter(l => l.obligation_id !== obligationId)
    controlIds.forEach(cid => all.push({ id: ensureUUID(), org_id: orgId, obligation_id: obligationId, control_id: cid, created_at: now }))
    setLocalItem('obligation_control_links', all)
  },

  async getObligationPolicyIds(obligationId: string): Promise<string[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('obligation_policy_links').select('policy_id').eq('obligation_id', obligationId)
      if (error) console.error('Supabase getObligationPolicyIds error:', error)
      if (!error && data) return (data as any[]).map(r => r.policy_id)
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<any[]>('obligation_policy_links', []).filter(l => l.obligation_id === obligationId).map(l => l.policy_id)
  },

  async setObligationPolicies(obligationId: string, policyIds: string[]): Promise<void> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      await supabase.from('obligation_policy_links').delete().eq('obligation_id', obligationId)
      if (policyIds.length > 0) {
        const rows = policyIds.map(pid => ({ id: ensureUUID(), org_id: orgId, obligation_id: obligationId, policy_id: pid, created_at: now }))
        const { error } = await supabase.from('obligation_policy_links').insert(rows)
        if (error) console.error('Supabase setObligationPolicies error:', error)
      }
      return
    }
    const all = getLocalItem<any[]>('obligation_policy_links', []).filter(l => l.obligation_id !== obligationId)
    policyIds.forEach(pid => all.push({ id: ensureUUID(), org_id: orgId, obligation_id: obligationId, policy_id: pid, created_at: now }))
    setLocalItem('obligation_policy_links', all)
  },

  // Risk/control/policy link counts per obligation (for the register table)
  async getObligationLinkCounts(): Promise<Record<string, { risks: number; controls: number; policies: number }>> {
    const counts: Record<string, { risks: number; controls: number; policies: number }> = {}
    const bump = (id: string, key: 'risks' | 'controls' | 'policies') => {
      if (!counts[id]) counts[id] = { risks: 0, controls: 0, policies: 0 }
      counts[id][key]++
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const [{ data: rl }, { data: cl }, { data: pl }] = await Promise.all([
        supabase.from('obligation_risk_links').select('obligation_id'),
        supabase.from('obligation_control_links').select('obligation_id'),
        supabase.from('obligation_policy_links').select('obligation_id'),
      ])
      ;((rl as any[]) ?? []).forEach(r => bump(r.obligation_id, 'risks'))
      ;((cl as any[]) ?? []).forEach(c => bump(c.obligation_id, 'controls'))
      ;((pl as any[]) ?? []).forEach(p => bump(p.obligation_id, 'policies'))
      return counts
    }
    getLocalItem<any[]>('obligation_risk_links', []).forEach(l => bump(l.obligation_id, 'risks'))
    getLocalItem<any[]>('obligation_control_links', []).forEach(l => bump(l.obligation_id, 'controls'))
    getLocalItem<any[]>('obligation_policy_links', []).forEach(l => bump(l.obligation_id, 'policies'))
    return counts
  },

  // Per-obligation control + policy id arrays (for showing codes in the register)
  async getObligationLinkMaps(): Promise<Record<string, { controlIds: string[]; policyIds: string[] }>> {
    const maps: Record<string, { controlIds: string[]; policyIds: string[] }> = {}
    const ensure = (id: string) => { if (!maps[id]) maps[id] = { controlIds: [], policyIds: [] }; return maps[id] }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const [{ data: cl }, { data: pl }] = await Promise.all([
        supabase.from('obligation_control_links').select('obligation_id, control_id'),
        supabase.from('obligation_policy_links').select('obligation_id, policy_id'),
      ])
      ;((cl as any[]) ?? []).forEach(c => ensure(c.obligation_id).controlIds.push(c.control_id))
      ;((pl as any[]) ?? []).forEach(p => ensure(p.obligation_id).policyIds.push(p.policy_id))
      return maps
    }
    getLocalItem<any[]>('obligation_control_links', []).forEach(l => ensure(l.obligation_id).controlIds.push(l.control_id))
    getLocalItem<any[]>('obligation_policy_links', []).forEach(l => ensure(l.obligation_id).policyIds.push(l.policy_id))
    return maps
  },

  // ─── REGULATORY CHANGE MANAGEMENT ────────────────────────────────────────────
  async getRegulatoryChanges(): Promise<RegulatoryChange[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('regulatory_changes').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getRegulatoryChanges error:', error)
      if (!error && data) return data as RegulatoryChange[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<RegulatoryChange[]>('regulatory_changes', MOCK_REGULATORY_CHANGES)
  },

  async saveRegulatoryChange(item: RegulatoryChange): Promise<RegulatoryChange> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    const sanitized: RegulatoryChange = { ...item, id: ensureUUID(item.id), org_id: orgId, updated_at: now }
    if (!sanitized.change_code) {
      const existing = await this.getRegulatoryChanges()
      const year = new Date().getFullYear()
      sanitized.change_code = `RCM-${year}-${String(existing.length + 1).padStart(3, '0')}`
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const payload: any = { ...sanitized }
      const dbColumns = [
        'id', 'org_id', 'change_code', 'title', 'source', 'regulator', 'change_date', 'effective_date',
        'description', 'impact_assessment', 'business_effect', 'assessor', 'action_plan',
        'responsible_structure', 'responsible_person', 'requirement_link_id',
        'status', 'created_at', 'updated_at'
      ]
      for (const key of Object.keys(payload)) {
        if (!dbColumns.includes(key)) delete payload[key]
      }
      const { data, error } = await supabase.from('regulatory_changes').upsert(payload).select().single()
      if (error) console.error('Supabase saveRegulatoryChange error:', error)
      if (!error && data) return data as RegulatoryChange
    }
    const current = getLocalItem<RegulatoryChange[]>('regulatory_changes', [])
    const idx = current.findIndex(i => i.id === sanitized.id)
    if (idx >= 0) current[idx] = sanitized
    else current.unshift(sanitized)
    setLocalItem('regulatory_changes', current)
    return sanitized
  },

  async deleteRegulatoryChange(id: string): Promise<void> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      await supabase.from('regulatory_changes').delete().eq('id', id)
    }
    const current = getLocalItem<RegulatoryChange[]>('regulatory_changes', [])
    setLocalItem('regulatory_changes', current.filter(i => i.id !== id))
    setLocalItem('regulatory_change_links', getLocalItem<any[]>('regulatory_change_links', []).filter(l => l.change_id !== id))
  },

  async getRegulatoryChangeObligationIds(changeId: string): Promise<string[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('regulatory_change_links').select('obligation_id').eq('change_id', changeId)
      if (error) console.error('Supabase getRegulatoryChangeObligationIds error:', error)
      if (!error && data) return (data as any[]).map(r => r.obligation_id)
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<any[]>('regulatory_change_links', []).filter(l => l.change_id === changeId).map(l => l.obligation_id)
  },

  async setRegulatoryChangeObligations(changeId: string, obligationIds: string[]): Promise<void> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      await supabase.from('regulatory_change_links').delete().eq('change_id', changeId)
      if (obligationIds.length > 0) {
        const rows = obligationIds.map(oid => ({ id: ensureUUID(), org_id: orgId, change_id: changeId, obligation_id: oid, created_at: now }))
        const { error } = await supabase.from('regulatory_change_links').insert(rows)
        if (error) console.error('Supabase setRegulatoryChangeObligations error:', error)
      }
      return
    }
    const all = getLocalItem<any[]>('regulatory_change_links', []).filter(l => l.change_id !== changeId)
    obligationIds.forEach(oid => all.push({ id: ensureUUID(), org_id: orgId, change_id: changeId, obligation_id: oid, created_at: now }))
    setLocalItem('regulatory_change_links', all)
  },

  async getRegulatoryChangeAffectedCounts(): Promise<Record<string, number>> {
    const counts: Record<string, number> = {}
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data } = await supabase.from('regulatory_change_links').select('change_id')
      ;((data as any[]) ?? []).forEach(r => { counts[r.change_id] = (counts[r.change_id] ?? 0) + 1 })
      return counts
    }
    getLocalItem<any[]>('regulatory_change_links', []).forEach(l => { counts[l.change_id] = (counts[l.change_id] ?? 0) + 1 })
    return counts
  },

  // ─── INTERESTED PARTIES (ISO 37301/37001) ────────────────────────────────────
  async getInterestedParties(): Promise<InterestedParty[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('interested_parties').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getInterestedParties error:', error)
      if (!error && data) return data as InterestedParty[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<InterestedParty[]>('interested_parties', [])
  },

  async saveInterestedParty(item: InterestedParty): Promise<InterestedParty> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    const sanitized: InterestedParty = { ...item, id: ensureUUID(item.id), org_id: orgId, updated_at: now }
    if (!sanitized.party_code) {
      const existing = await this.getInterestedParties()
      const year = new Date().getFullYear()
      sanitized.party_code = `IP-${year}-${String(existing.length + 1).padStart(3, '0')}`
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const payload: any = { ...sanitized }
      const dbColumns = [
        'id', 'org_id', 'party_code', 'name', 'party_type',
        'needs_expectations', 'influence', 'owner', 'notes',
        'created_at', 'updated_at',
      ]
      for (const key of Object.keys(payload)) {
        if (!dbColumns.includes(key)) delete payload[key]
      }
      const { data, error } = await supabase.from('interested_parties').upsert(payload).select().single()
      if (error) console.error('Supabase saveInterestedParty error:', error)
      if (!error && data) return data as InterestedParty
    }
    const current = getLocalItem<InterestedParty[]>('interested_parties', [])
    const idx = current.findIndex(i => i.id === sanitized.id)
    if (idx >= 0) current[idx] = sanitized
    else current.unshift(sanitized)
    setLocalItem('interested_parties', current)
    return sanitized
  },

  async deleteInterestedParty(id: string): Promise<void> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      await supabase.from('interested_parties').delete().eq('id', id)
    }
    const current = getLocalItem<InterestedParty[]>('interested_parties', [])
    setLocalItem('interested_parties', current.filter(i => i.id !== id))
    setLocalItem('party_obligation_links', getLocalItem<any[]>('party_obligation_links', []).filter(l => l.party_id !== id))
  },

  // ── Interested Party ↔ Obligation links (M:N) ────────────────────────────────
  async getPartyObligationIds(partyId: string): Promise<string[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('party_obligation_links').select('obligation_id').eq('party_id', partyId)
      if (error) console.error('Supabase getPartyObligationIds error:', error)
      if (!error && data) return (data as any[]).map(r => r.obligation_id)
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<any[]>('party_obligation_links', []).filter(l => l.party_id === partyId).map(l => l.obligation_id)
  },

  async setPartyObligations(partyId: string, obligationIds: string[]): Promise<void> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      await supabase.from('party_obligation_links').delete().eq('party_id', partyId)
      if (obligationIds.length > 0) {
        const rows = obligationIds.map(oid => ({ id: ensureUUID(), org_id: orgId, party_id: partyId, obligation_id: oid, created_at: now }))
        const { error } = await supabase.from('party_obligation_links').insert(rows)
        if (error) console.error('Supabase setPartyObligations error:', error)
      }
      return
    }
    const all = getLocalItem<any[]>('party_obligation_links', []).filter(l => l.party_id !== partyId)
    obligationIds.forEach(oid => all.push({ id: ensureUUID(), org_id: orgId, party_id: partyId, obligation_id: oid, created_at: now }))
    setLocalItem('party_obligation_links', all)
  },

  async getPartyObligationCounts(): Promise<Record<string, number>> {
    const counts: Record<string, number> = {}
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data } = await supabase.from('party_obligation_links').select('party_id')
      ;((data as any[]) ?? []).forEach(r => { counts[r.party_id] = (counts[r.party_id] ?? 0) + 1 })
      return counts
    }
    getLocalItem<any[]>('party_obligation_links', []).forEach(l => { counts[l.party_id] = (counts[l.party_id] ?? 0) + 1 })
    return counts
  },

  // ─── BUSINESS PROCESSES (Control Map) ────────────────────────────────────────
  async getProcesses(): Promise<Process[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('processes').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getProcesses error:', error)
      if (!error && data) return data as Process[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<Process[]>('processes', [])
  },

  async saveProcess(item: Process): Promise<Process> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    const sanitized: Process = { ...item, id: ensureUUID(item.id), org_id: orgId, updated_at: now }
    if (!sanitized.code) {
      const existing = await this.getProcesses()
      const year = new Date().getFullYear()
      sanitized.code = `PRC-${year}-${String(existing.length + 1).padStart(3, '0')}`
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const payload: any = { ...sanitized }
      const dbColumns = ['id', 'org_id', 'code', 'name', 'owner_dept', 'owner_id', 'owner_name', 'status', 'criticality', 'automation', 'maturity', 'sub_processes', 'participant_depts', 'participant_people', 'description', 'created_at', 'updated_at']
      for (const key of Object.keys(payload)) {
        if (!dbColumns.includes(key)) delete payload[key]
      }
      const { data, error } = await supabase.from('processes').upsert(payload).select().single()
      if (error) console.error('Supabase saveProcess error:', error)
      if (!error && data) return data as Process
    }
    const current = getLocalItem<Process[]>('processes', [])
    const idx = current.findIndex(p => p.id === sanitized.id)
    if (idx >= 0) current[idx] = sanitized
    else current.unshift(sanitized)
    setLocalItem('processes', current)
    return sanitized
  },

  async deleteProcess(id: string): Promise<void> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      await supabase.from('processes').delete().eq('id', id)
    }
    setLocalItem('processes', getLocalItem<Process[]>('processes', []).filter(p => p.id !== id))
    for (const t of ['process_control_links', 'process_policy_links', 'process_risk_links', 'process_obligation_links']) {
      setLocalItem(t, getLocalItem<any[]>(t, []).filter(l => l.process_id !== id))
    }
  },

  async getProcessControlIds(processId: string): Promise<string[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('process_control_links').select('control_id').eq('process_id', processId)
      if (error) console.error('Supabase getProcessControlIds error:', error)
      if (!error && data) return (data as any[]).map(r => r.control_id)
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<any[]>('process_control_links', []).filter(l => l.process_id === processId).map(l => l.control_id)
  },

  async setProcessControls(processId: string, controlIds: string[]): Promise<void> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      await supabase.from('process_control_links').delete().eq('process_id', processId)
      if (controlIds.length > 0) {
        const rows = controlIds.map(cid => ({ id: ensureUUID(), org_id: orgId, process_id: processId, control_id: cid, created_at: now }))
        const { error } = await supabase.from('process_control_links').insert(rows)
        if (error) console.error('Supabase setProcessControls error:', error)
      }
      return
    }
    const all = getLocalItem<any[]>('process_control_links', []).filter(l => l.process_id !== processId)
    controlIds.forEach(cid => all.push({ id: ensureUUID(), org_id: orgId, process_id: processId, control_id: cid, created_at: now }))
    setLocalItem('process_control_links', all)
  },

  async getProcessControlCounts(): Promise<Record<string, number>> {
    const counts: Record<string, number> = {}
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data } = await supabase.from('process_control_links').select('process_id')
      ;((data as any[]) ?? []).forEach(r => { counts[r.process_id] = (counts[r.process_id] ?? 0) + 1 })
      return counts
    }
    getLocalItem<any[]>('process_control_links', []).forEach(l => { counts[l.process_id] = (counts[l.process_id] ?? 0) + 1 })
    return counts
  },

  // ── Process ↔ policy / risk / obligation links (phase 31) ────────────────────
  async _getProcessLinkIds(table: string, col: string, processId: string): Promise<string[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const { data, error } = await createClient().from(table).select(col).eq('process_id', processId)
      if (!error && data) return (data as any[]).map(r => r[col])
    }
    return getLocalItem<any[]>(table, []).filter(l => l.process_id === processId).map(l => l[col])
  },
  async _setProcessLinks(table: string, col: string, processId: string, ids: string[]): Promise<void> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      await supabase.from(table).delete().eq('process_id', processId)
      if (ids.length > 0) {
        const rows = ids.map(v => ({ id: ensureUUID(), org_id: orgId, process_id: processId, [col]: v, created_at: now }))
        const { error } = await supabase.from(table).insert(rows)
        if (error) console.error(`Supabase set ${table} error:`, error)
      }
      return
    }
    const all = getLocalItem<any[]>(table, []).filter(l => l.process_id !== processId)
    ids.forEach(v => all.push({ id: ensureUUID(), org_id: orgId, process_id: processId, [col]: v, created_at: now }))
    setLocalItem(table, all)
  },
  async getProcessPolicyIds(id: string): Promise<string[]> { return this._getProcessLinkIds('process_policy_links', 'policy_id', id) },
  async setProcessPolicies(id: string, ids: string[]): Promise<void> { return this._setProcessLinks('process_policy_links', 'policy_id', id, ids) },
  async getProcessRiskIds(id: string): Promise<string[]> { return this._getProcessLinkIds('process_risk_links', 'risk_id', id) },
  async setProcessRisks(id: string, ids: string[]): Promise<void> { return this._setProcessLinks('process_risk_links', 'risk_id', id, ids) },
  async getProcessObligationIds(id: string): Promise<string[]> { return this._getProcessLinkIds('process_obligation_links', 'obligation_id', id) },
  async setProcessObligations(id: string, ids: string[]): Promise<void> { return this._setProcessLinks('process_obligation_links', 'obligation_id', id, ids) },
  async getProcessDocumentIds(id: string): Promise<string[]> { return this._getProcessLinkIds('process_document_links', 'document_id', id) },
  async setProcessDocuments(id: string, ids: string[]): Promise<void> { return this._setProcessLinks('process_document_links', 'document_id', id, ids) },

  // Per-process id arrays for controls/risks/obligations/policies/documents (for chips)
  async getProcessLinkMaps(): Promise<Record<string, { controlIds: string[]; riskIds: string[]; obligationIds: string[]; policyIds: string[]; documentIds: string[] }>> {
    const maps: Record<string, { controlIds: string[]; riskIds: string[]; obligationIds: string[]; policyIds: string[]; documentIds: string[] }> = {}
    const ensure = (id: string) => { if (!maps[id]) maps[id] = { controlIds: [], riskIds: [], obligationIds: [], policyIds: [], documentIds: [] }; return maps[id] }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const [{ data: cl }, { data: rl }, { data: ol }, { data: pl }, { data: dl }] = await Promise.all([
        supabase.from('process_control_links').select('process_id, control_id'),
        supabase.from('process_risk_links').select('process_id, risk_id'),
        supabase.from('process_obligation_links').select('process_id, obligation_id'),
        supabase.from('process_policy_links').select('process_id, policy_id'),
        supabase.from('process_document_links').select('process_id, document_id'),
      ])
      ;((cl as any[]) ?? []).forEach(r => ensure(r.process_id).controlIds.push(r.control_id))
      ;((rl as any[]) ?? []).forEach(r => ensure(r.process_id).riskIds.push(r.risk_id))
      ;((ol as any[]) ?? []).forEach(r => ensure(r.process_id).obligationIds.push(r.obligation_id))
      ;((pl as any[]) ?? []).forEach(r => ensure(r.process_id).policyIds.push(r.policy_id))
      ;((dl as any[]) ?? []).forEach(r => ensure(r.process_id).documentIds.push(r.document_id))
      return maps
    }
    getLocalItem<any[]>('process_control_links', []).forEach(l => ensure(l.process_id).controlIds.push(l.control_id))
    getLocalItem<any[]>('process_risk_links', []).forEach(l => ensure(l.process_id).riskIds.push(l.risk_id))
    getLocalItem<any[]>('process_obligation_links', []).forEach(l => ensure(l.process_id).obligationIds.push(l.obligation_id))
    getLocalItem<any[]>('process_policy_links', []).forEach(l => ensure(l.process_id).policyIds.push(l.policy_id))
    getLocalItem<any[]>('process_document_links', []).forEach(l => ensure(l.process_id).documentIds.push(l.document_id))
    return maps
  },

  async getProcessLinkCounts(): Promise<Record<string, { policies: number; risks: number; obligations: number }>> {
    const counts: Record<string, { policies: number; risks: number; obligations: number }> = {}
    const ensure = (id: string) => { if (!counts[id]) counts[id] = { policies: 0, risks: 0, obligations: 0 }; return counts[id] }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const [{ data: pl }, { data: rl }, { data: ol }] = await Promise.all([
        supabase.from('process_policy_links').select('process_id'),
        supabase.from('process_risk_links').select('process_id'),
        supabase.from('process_obligation_links').select('process_id'),
      ])
      ;((pl as any[]) ?? []).forEach(r => ensure(r.process_id).policies++)
      ;((rl as any[]) ?? []).forEach(r => ensure(r.process_id).risks++)
      ;((ol as any[]) ?? []).forEach(r => ensure(r.process_id).obligations++)
      return counts
    }
    getLocalItem<any[]>('process_policy_links', []).forEach(l => ensure(l.process_id).policies++)
    getLocalItem<any[]>('process_risk_links', []).forEach(l => ensure(l.process_id).risks++)
    getLocalItem<any[]>('process_obligation_links', []).forEach(l => ensure(l.process_id).obligations++)
    return counts
  },

  // ─── RISK APPETITE STATEMENTS (phase 30) ─────────────────────────────────────
  async getRiskAppetite(): Promise<AppetiteEntry[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const { data, error } = await createClient().from('risk_appetite_statements').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getRiskAppetite error:', error)
      // Köhnə sətirlərdə kateqoriya hələ 'cybersecurity'/'legal'/'hr' ola bilər —
      // normalizeCategory onları cari taksonomiyaya gətirir ('overall' toxunulmaz).
      if (!error && data) return (data as AppetiteEntry[]).map(s => ({
        ...s,
        risk_category: s.risk_category === 'overall' ? 'overall' : normalizeCategory(s.risk_category),
      }))
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<AppetiteEntry[]>('risk_appetite_statements', [])
  },
  async saveRiskAppetite(item: AppetiteEntry): Promise<AppetiteEntry> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    const s: AppetiteEntry = { ...item, id: ensureUUID(item.id), org_id: orgId, updated_at: now }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      // Sütun siyahısı bazadakı risk_appetite_statements ilə eynidir; kənar açar
      // göndərmək PostgREST-də bütün upsert-i düşürür.
      const cols = ['id','org_id','title','risk_category','description','appetite_level','tolerance_level',
        'threshold_green','threshold_amber','threshold_red','max_residual_score','status',
        'effective_date','review_date','business_unit','version','created_at','updated_at']
      const payload: any = { ...s }; for (const k of Object.keys(payload)) if (!cols.includes(k)) delete payload[k]
      const { data, error } = await createClient().from('risk_appetite_statements').upsert(payload).select().single()
      if (error) console.error('saveRiskAppetite error:', error)
      if (!error && data) return data as AppetiteEntry
    }
    const cur = getLocalItem<AppetiteEntry[]>('risk_appetite_statements', [])
    const i = cur.findIndex(x => x.id === s.id); if (i >= 0) cur[i] = s; else cur.unshift(s)
    setLocalItem('risk_appetite_statements', cur); return s
  },
  async deleteRiskAppetite(id: string): Promise<void> {
    if (isSupabaseConfigured()) { const { createClient } = await import('./supabase/client'); await createClient().from('risk_appetite_statements').delete().eq('id', id) }
    setLocalItem('risk_appetite_statements', getLocalItem<AppetiteEntry[]>('risk_appetite_statements', []).filter(x => x.id !== id))
  },

  // ─── FINANCIAL RISKS (phase 30) ──────────────────────────────────────────────
  async getFinancialRisks(): Promise<FinancialRisk[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const { data, error } = await createClient().from('financial_risks').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getFinancialRisks error:', error)
      if (!error && data) return data as FinancialRisk[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<FinancialRisk[]>('financial_risks', [])
  },
  async saveFinancialRisk(item: FinancialRisk): Promise<FinancialRisk> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    const s: FinancialRisk = { ...item, id: ensureUUID(item.id), org_id: orgId, updated_at: now }
    if (!s.code) { const all = await this.getFinancialRisks(); s.code = `FR-${new Date().getFullYear()}-${String(all.length + 1).padStart(3, '0')}` }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const cols = ['id','org_id','code','title','kind','exposure_amount','currency','likelihood','impact','level','notes','owner','created_at','updated_at']
      const payload: any = { ...s }; for (const k of Object.keys(payload)) if (!cols.includes(k)) delete payload[k]
      const { data, error } = await createClient().from('financial_risks').upsert(payload).select().single()
      if (error) console.error('saveFinancialRisk error:', error)
      if (!error && data) return data as FinancialRisk
    }
    const cur = getLocalItem<FinancialRisk[]>('financial_risks', [])
    const i = cur.findIndex(x => x.id === s.id); if (i >= 0) cur[i] = s; else cur.unshift(s)
    setLocalItem('financial_risks', cur); return s
  },
  async deleteFinancialRisk(id: string): Promise<void> {
    if (isSupabaseConfigured()) { const { createClient } = await import('./supabase/client'); await createClient().from('financial_risks').delete().eq('id', id) }
    setLocalItem('financial_risks', getLocalItem<FinancialRisk[]>('financial_risks', []).filter(x => x.id !== id))
  },

  // ─── STRESS TESTS (phase 30) ─────────────────────────────────────────────────
  async getStressTests(): Promise<StressTest[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const { data, error } = await createClient().from('stress_tests').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getStressTests error:', error)
      if (!error && data) return data as StressTest[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<StressTest[]>('stress_tests', [])
  },
  async saveStressTest(item: StressTest): Promise<StressTest> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    const s: StressTest = { ...item, id: ensureUUID(item.id), org_id: orgId, updated_at: now }
    if (!s.code) { const all = await this.getStressTests(); s.code = `ST-${new Date().getFullYear()}-${String(all.length + 1).padStart(3, '0')}` }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const cols = ['id','org_id','code','scenario','description','assumption','result_impact','outcome','tested_at','owner','created_at','updated_at']
      const payload: any = { ...s }; for (const k of Object.keys(payload)) if (!cols.includes(k)) delete payload[k]
      const { data, error } = await createClient().from('stress_tests').upsert(payload).select().single()
      if (error) console.error('saveStressTest error:', error)
      if (!error && data) return data as StressTest
    }
    const cur = getLocalItem<StressTest[]>('stress_tests', [])
    const i = cur.findIndex(x => x.id === s.id); if (i >= 0) cur[i] = s; else cur.unshift(s)
    setLocalItem('stress_tests', cur); return s
  },
  async deleteStressTest(id: string): Promise<void> {
    if (isSupabaseConfigured()) { const { createClient } = await import('./supabase/client'); await createClient().from('stress_tests').delete().eq('id', id) }
    setLocalItem('stress_tests', getLocalItem<StressTest[]>('stress_tests', []).filter(x => x.id !== id))
  },

  // ─── WHISTLEBLOWING (phase 28) ───────────────────────────────────────────────
  async getWhistleblowReports(): Promise<WhistleblowReport[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const { data, error } = await createClient().from('whistleblow_reports').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getWhistleblowReports error:', error)
      if (!error && data) return data as WhistleblowReport[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<WhistleblowReport[]>('whistleblow_reports', [])
  },
  async saveWhistleblowReport(item: WhistleblowReport): Promise<WhistleblowReport> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    const s: WhistleblowReport = { ...item, id: ensureUUID(item.id), org_id: orgId, updated_at: now }
    if (!s.code) { const all = await this.getWhistleblowReports(); s.code = `WB-${new Date().getFullYear()}-${String(all.length + 1).padStart(3, '0')}` }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const cols = ['id','org_id','code','source','subject','body_iv','body_cipher','status','risk_id','received_at','created_at','updated_at']
      const payload: any = { ...s }; for (const k of Object.keys(payload)) if (!cols.includes(k)) delete payload[k]
      const { data, error } = await createClient().from('whistleblow_reports').upsert(payload).select().single()
      if (error) console.error('saveWhistleblowReport error:', error)
      if (!error && data) return data as WhistleblowReport
    }
    const cur = getLocalItem<WhistleblowReport[]>('whistleblow_reports', [])
    const i = cur.findIndex(x => x.id === s.id); if (i >= 0) cur[i] = s; else cur.unshift(s)
    setLocalItem('whistleblow_reports', cur); return s
  },
  async deleteWhistleblowReport(id: string): Promise<void> {
    if (isSupabaseConfigured()) { const { createClient } = await import('./supabase/client'); await createClient().from('whistleblow_reports').delete().eq('id', id) }
    setLocalItem('whistleblow_reports', getLocalItem<WhistleblowReport[]>('whistleblow_reports', []).filter(x => x.id !== id))
  },

  // ─── COMPLIANCE MONITORING & ASSESSMENT (phase 34) ───────────────────────────
  async getComplianceAssessments(): Promise<ComplianceAssessment[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const { data, error } = await createClient().from('compliance_assessments').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getComplianceAssessments error:', error)
      if (!error && data) return data as ComplianceAssessment[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<ComplianceAssessment[]>('compliance_assessments', [])
  },
  async saveComplianceAssessment(item: ComplianceAssessment): Promise<ComplianceAssessment> {
    const orgId = await getCurrentOrgId()
    const now = new Date().toISOString()
    const s: ComplianceAssessment = { ...item, id: ensureUUID(item.id), org_id: orgId, updated_at: now }
    const existing = await this.getComplianceAssessments()
    const prior = existing.find(a => a.id === s.id) ?? null
    if (!s.code) { s.code = `CMP-${new Date().getFullYear()}-${String(existing.length + 1).padStart(3, '0')}` }

    // Compliant → roll next review date forward by frequency
    if (s.result === 'compliant') {
      const months: Record<string, number> = { monthly: 1, quarterly: 3, semiannual: 6, annual: 12, adhoc: 0 }
      const base = s.last_review_date ? new Date(s.last_review_date) : new Date()
      const add = months[s.frequency] ?? 3
      if (add > 0) { const d = new Date(base); d.setMonth(d.getMonth() + add); s.next_review_date = d.toISOString().slice(0, 10) }
    }

    // Non-compliant → auto-create an incident once (dedup via created_incident_id)
    if (s.result === 'non_compliant' && !s.created_incident_id) {
      try {
        const inc = await this.saveIncident({
          id: crypto.randomUUID(), org_id: orgId,
          title: `Non-compliance: ${s.title || s.code}`,
          description: s.observed_state || s.findings || 'Compliance monitoring non-compliance',
          severity: 'high', status: 'open', workflow_stage: 'intake',
          incident_category: 'Compliance breach',
          control_id: s.control_id, compliance_obligation_id: s.obligation_id,
          created_at: now, updated_at: now,
        } as Incident)
        s.created_incident_id = inc.id
      } catch (e) { console.error('auto-incident from assessment failed:', e) }
    }

    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const cols = ['id','org_id','code','title','control_id','obligation_id','frequency','owner','last_review_date','next_review_date','result','observed_state','evidence_url','evidence_file_name','findings','remediation_plan','created_incident_id','created_at','updated_at']
      const payload: any = { ...s, control_id: s.control_id || null, obligation_id: s.obligation_id || null, created_incident_id: s.created_incident_id || null }
      for (const k of Object.keys(payload)) if (!cols.includes(k)) delete payload[k]
      const { data, error } = await createClient().from('compliance_assessments').upsert(payload).select().single()
      if (error) console.error('saveComplianceAssessment error:', error)
      if (!error && data) { await this._logAssessmentHistory(s, prior); return data as ComplianceAssessment }
    }
    const cur = getLocalItem<ComplianceAssessment[]>('compliance_assessments', [])
    const i = cur.findIndex(x => x.id === s.id); if (i >= 0) cur[i] = s; else cur.unshift(s)
    setLocalItem('compliance_assessments', cur)
    await this._logAssessmentHistory(s, prior)
    return s
  },
  // Append a history snapshot when the result changes (or first assessment)
  async _logAssessmentHistory(s: ComplianceAssessment, prior: ComplianceAssessment | null): Promise<void> {
    if (prior && prior.result === s.result) return
    const profile = await getCurrentProfile()
    const row = {
      id: ensureUUID(), org_id: s.org_id, assessment_id: s.id,
      result: s.result, observed_state: s.observed_state ?? null,
      changed_by: profile?.full_name ?? 'System', created_at: new Date().toISOString(),
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const { error } = await createClient().from('compliance_assessment_history').insert(row)
      if (error) console.error('logAssessmentHistory error:', error)
      return
    }
    const all = getLocalItem<any[]>('compliance_assessment_history', [])
    all.unshift(row); setLocalItem('compliance_assessment_history', all)
  },
  async getAssessmentHistory(assessmentId: string): Promise<ComplianceAssessmentHistory[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const { data } = await createClient().from('compliance_assessment_history').select('*').eq('assessment_id', assessmentId).order('created_at', { ascending: false })
      return (data ?? []) as ComplianceAssessmentHistory[]
    }
    return getLocalItem<ComplianceAssessmentHistory[]>('compliance_assessment_history', []).filter(h => h.assessment_id === assessmentId).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  },
  async deleteComplianceAssessment(id: string): Promise<void> {
    if (isSupabaseConfigured()) { const { createClient } = await import('./supabase/client'); await createClient().from('compliance_assessments').delete().eq('id', id) }
    setLocalItem('compliance_assessments', getLocalItem<ComplianceAssessment[]>('compliance_assessments', []).filter(x => x.id !== id))
  },

  // ─── GRC INTAKE ITEMS ──────────────────────────────────────────────────────
  async getGRCIntakeItems(): Promise<GRCIntakeItem[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('grc_intake_items').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getGRCIntakeItems error:', error)
      if (!error && data) return data as GRCIntakeItem[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<GRCIntakeItem[]>('grc_intake_items', [])
  },

  async saveGRCIntakeItem(item: GRCIntakeItem): Promise<GRCIntakeItem> {
    const orgId = await getCurrentOrgId()
    const sanitized = {
      ...item,
      id: ensureUUID(item.id),
      org_id: orgId
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const payload: any = { ...sanitized }
      // DİQQƏT: bu siyahı grc_intake_items-in BÜTÜN sütunlarını saymalıdır.
      // Siyahıda olmayan sahə upsert-dən əvvəl silinir — yəni natamam siyahı
      // xəta vermir, sadəcə datanı sükutla itirir. phase66-ya qədər aşağıdaki
      // ikinci blok (risk qiymətləndirmə + treatment) burada yox idi və bütün
      // RCSA axını hər saxlamada itirdi. Yeni miqrasiya sütun əlavə edəndə
      // buraya da əlavə et.
      const dbColumns = [
        'id', 'org_id', 'type', 'title', 'description', 'classification',
        'mapped_control_ids', 'evidence_url', 'evidence_note', 'status',
        'step', 'gap_identified', 'risk_creation_required', 'risk_created_id',
        'created_at',
        // phase66 — risk qiymətləndirmə
        'inherent_likelihood', 'inherent_impact', 'inherent_risk_level',
        'control_effectiveness', 'residual_likelihood', 'residual_impact',
        'residual_risk_level',
        // phase66 — nəzarət/təsdiq zənciri
        'risk_owner_id', 'risk_owner_reviewed_at', 'mgt_reviewer_id', 'mgt_reviewed_at',
        // phase66 — appetite qərarı və treatment axını
        'appetite_decision', 'action_plan', 'assigned_to', 'implementation_due',
        'implementation_evidence_url', 'validation_note', 'validated_at',
        'validated_by', 'post_treatment_appetite', 'escalated_at',
        'committee_decision', 'closed_at',
      ]
      for (const key of Object.keys(payload)) {
        if (!dbColumns.includes(key)) {
          delete payload[key]
        }
      }
      // Boş sətri NULL-a çevir: stepper-in select/input-ları təmizlənəndə ''
      // yazır, bu isə CHECK-li (control_effectiveness, appetite_decision…),
      // uuid və timestamptz sütunlarını 22P02/22007 ilə sındırardı.
      const nullIfBlank = [
        'inherent_risk_level', 'control_effectiveness', 'residual_risk_level',
        'risk_owner_id', 'risk_owner_reviewed_at', 'mgt_reviewer_id', 'mgt_reviewed_at',
        'appetite_decision', 'validated_at', 'post_treatment_appetite',
        'escalated_at', 'closed_at',
      ]
      for (const key of nullIfBlank) {
        if (payload[key] === '') payload[key] = null
      }
      const { data, error } = await supabase.from('grc_intake_items').upsert(payload).select().single()
      if (error) console.error('Supabase saveGRCIntakeItem error:', error)
      if (!error && data) return data as GRCIntakeItem
    }
    const current = getLocalItem<GRCIntakeItem[]>('grc_intake_items', [])
    const idx = current.findIndex(i => i.id === sanitized.id)
    if (idx >= 0) {
      current[idx] = sanitized
    } else {
      current.unshift(sanitized)
    }
    setLocalItem('grc_intake_items', current)

    await this.addActivity({
      id: ensureUUID(),
      org_id: sanitized.org_id,
      action: idx >= 0 ? `updated intake: ${sanitized.title}` : `registered new GRC intake: ${sanitized.title}`,
      entity_type: 'intake',
      entity_id: sanitized.id,
      entity_title: sanitized.title,
      created_at: new Date().toISOString()
    })

    return sanitized
  },

  async deleteGRCIntakeItem(id: string): Promise<boolean> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { error } = await supabase.from('grc_intake_items').delete().eq('id', id)
      if (!error) return true
    }
    const current = getLocalItem<GRCIntakeItem[]>('grc_intake_items', [])
    const filtered = current.filter(i => i.id !== id)
    setLocalItem('grc_intake_items', filtered)
    return true
  },

  // ─── PROFILES (users) ──────────────────────────────────────────────────────
  async getProfiles(): Promise<UserProfile[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('profiles').select('*').order('full_name')
      if (error) console.error('Supabase getProfiles error:', error)
      if (!error && data) return data as UserProfile[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return MOCK_USERS
  },

  // Rol təyini — yalnız super_admin. DB tərəfdə guard_role_change trigger-i
  // + one_super_admin_per_org index qoruyur (bax phase45). Xəta mesajı ötürülür.
  async updateProfileRole(id: string, role: UserRole): Promise<{ ok: boolean; error?: string }> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      // Adı loga yazmaq üçün dəyişiklikdən ƏVVƏL oxuyuruq
      const { data: before } = await supabase.from('profiles').select('full_name, role').eq('id', id).single()
      const { error } = await supabase.from('profiles').update({ role }).eq('id', id)
      if (error) return { ok: false, error: error.message }
      // Səlahiyyət dəyişikliyi audit izində görünməlidir (GRC tələbi)
      await this.logActivity({
        action: 'role changed',
        entity_type: 'user',
        entity_id: id,
        entity_title: `${before?.full_name ?? id}: ${before?.role ?? '?'} → ${role}`,
      })
      return { ok: true }
    }
    return { ok: true }
  },

  // ─── VƏZİFƏ TRANSFERİ (Succession) — yalnız super_admin (phase53) ───────────
  // Köhnə şəxsin məsuliyyətlərini yeni şəxsə köçürür: risk (owner_id),
  // org_units (head_user_id), vendor (contact_name). Köhnə profil deaktiv/silinir.
  //
  // DİQQƏT: risks cədvəlində Supabase tərəfdə owner_name sütunu YOXDUR —
  // saveRisk onu payload-dan silir (bax _sanitizeRisk). Ona görə uyğunlaşdırma
  // owner_id (UUID) üzərindən gedir; owner_name yalnız localStorage rejimində
  // mövcud olduğu üçün ehtiyat şərt kimi saxlanılır.
  _matchesOwner(r: Risk, fromUserId: string, fromName?: string): boolean {
    return r.owner_id === fromUserId || (!!fromName && r.owner_name === fromName)
  },

  async previewTransfer(fromUserId: string): Promise<{ risks: number; units: number; vendors: number }> {
    const profiles = await this.getProfiles()
    const fromName = profiles.find(p => p.id === fromUserId)?.full_name
    const [risks, units, vendors] = await Promise.all([this.getRisks(), this.getOrgUnits(), this.getVendors()])
    return {
      risks: risks.filter(r => this._matchesOwner(r, fromUserId, fromName)).length,
      units: units.filter(u => u.head_user_id === fromUserId).length,
      vendors: fromName ? vendors.filter(v => v.contact_name === fromName).length : 0,
    }
  },

  async transferOwnership(
    fromUserId: string,
    toUserId: string,
  ): Promise<{ ok: boolean; counts: { risks: number; units: number; vendors: number }; error?: string }> {
    const counts = { risks: 0, units: 0, vendors: 0 }
    try {
      const profiles = await this.getProfiles()
      const fromName = profiles.find(p => p.id === fromUserId)?.full_name
      const toName = profiles.find(p => p.id === toUserId)?.full_name
      const configured = isSupabaseConfigured()
      const supabase = configured ? (await import('./supabase/client')).createClient() : null

      // Risklər — məsul şəxs. created_by dəyişmir (maker qalır).
      // Supabase-də yalnız owner_id yazılır (owner_name sütunu yoxdur);
      // localStorage rejimində hər ikisi yenilənir.
      const risks = await this.getRisks()
      const risksToMove = risks.filter(r => this._matchesOwner(r, fromUserId, fromName))
      counts.risks = risksToMove.length
      if (counts.risks) {
        if (supabase) {
          const { error } = await supabase.from('risks').update({ owner_id: toUserId }).eq('owner_id', fromUserId)
          if (error) throw error
        } else {
          setLocalItem('risks', risks.map(r => (this._matchesOwner(r, fromUserId, fromName) ? { ...r, owner_name: toName, owner_id: toUserId } : r)))
        }
      }

      // Org units — head_user_id
      const units = await this.getOrgUnits()
      const unitsToMove = units.filter(u => u.head_user_id === fromUserId)
      counts.units = unitsToMove.length
      if (counts.units) {
        if (supabase) await supabase.from('org_units').update({ head_user_id: toUserId }).eq('head_user_id', fromUserId)
        else setLocalItem('org_units', units.map(u => (u.head_user_id === fromUserId ? { ...u, head_user_id: toUserId } : u)))
      }

      // Vendorlar — contact_name
      const vendors = await this.getVendors()
      const vendorsToMove = fromName ? vendors.filter(v => v.contact_name === fromName) : []
      counts.vendors = vendorsToMove.length
      if (counts.vendors) {
        if (supabase) await supabase.from('vendors').update({ contact_name: toName }).eq('contact_name', fromName)
        else setLocalItem('vendors', vendors.map(v => (v.contact_name === fromName ? { ...v, contact_name: toName } : v)))
      }

      // Köhnə profilin taleyi — HƏMİŞƏ deaktivləşdirmə.
      //
      // Əvvəl 'delete' seçimi profiles sətrini silirdi, amma auth istifadəçisi
      // qalırdı. Həmin e-poçtla növbəti girişdə getCurrentProfile() sətri tapmayıb
      // YENİDƏN yaradırdı: ad auth metadata-dan (hesabı qeydiyyatdan keçirən şəxs),
      // rol isə 'employee'. Yəni super_admin sakitcə başqa adlı adi user-ə çevrilirdi.
      // Profili tam silmək yalnız auth istifadəçisi ilə birlikdə mümkündür
      // (Supabase → Authentication → Users), ona görə burada sətri saxlayırıq.
      if (supabase) {
        try {
          const { error: dispErr } = await supabase.from('profiles').update({ is_active: false }).eq('id', fromUserId)
          if (dispErr) throw dispErr
        } catch (e) { console.error('transfer profile disposition error:', e) }
      }

      await this.logActivity({
        action: 'transfer',
        entity_type: 'user',
        entity_id: toUserId,
        entity_title: `${fromName ?? fromUserId} → ${toName ?? toUserId} (${counts.risks}R/${counts.units}B/${counts.vendors}V)`,
      })
      return { ok: true, counts }
    } catch (e: any) {
      return { ok: false, counts, error: e?.message ?? 'Transfer failed' }
    }
  },

  // ─── XÜSUSİ İCAZƏLƏR (Access Exceptions) — yalnız super_admin (phase53) ─────
  async getAccessExceptions(): Promise<AccessException[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('access_exceptions').select('*').order('created_at', { ascending: false })
      if (error) console.error('Supabase getAccessExceptions error:', error)
      if (!error && data) return data as AccessException[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<AccessException[]>('access_exceptions', [])
  },

  async createAccessException(input: Omit<AccessException, 'id' | 'org_id' | 'created_at'>): Promise<AccessException> {
    const orgId = await getCurrentOrgId()
    const record: AccessException = {
      ...input,
      id: ensureUUID(),
      org_id: orgId,
      created_at: new Date().toISOString(),
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const payload: any = { ...record }
      delete payload.user_name; delete payload.entity_label // görünüş sahələri, DB-də olmaya bilər
      const { data, error } = await supabase.from('access_exceptions').insert(payload).select().single()
      if (!error && data) {
        await this.logActivity({ action: 'grant_access', entity_type: 'access_exception', entity_id: (data as any).id, entity_title: `${record.user_name ?? ''} · ${record.entity_type} · ${record.permission}` })
        return { ...(data as AccessException), user_name: record.user_name, entity_label: record.entity_label }
      }
      // Supabase konfiqurasiyalıdırsa localStorage-a DÜŞMÜRÜK: icazə bir
      // təhlükəsizlik qeydidir, RLS onu yalnız bazadan oxuyur. Sükutla yerli
      // yaddaşa yazmaq UI-da "Access Granted" göstərir, halbuki icazə əslində
      // verilməyib (phase66-ya qədər entity_id sütunu yox idi → hər veriliş
      // 42703 ilə uğursuz olurdu və heç kim xəbər tutmurdu).
      console.error('Supabase createAccessException error:', error)
      throw new Error(error?.message ?? 'Access exception could not be created')
    }
    const current = getLocalItem<AccessException[]>('access_exceptions', [])
    current.unshift(record)
    setLocalItem('access_exceptions', current)
    await this.logActivity({ action: 'grant_access', entity_type: 'access_exception', entity_id: record.id, entity_title: `${record.user_name ?? ''} · ${record.entity_type} · ${record.permission}` })
    return record
  },

  async revokeAccessException(id: string): Promise<boolean> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { error } = await supabase.from('access_exceptions').update({ revoked: true }).eq('id', id)
      if (!error) { await this.logActivity({ action: 'revoke_access', entity_type: 'access_exception', entity_id: id }); return true }
    }
    const current = getLocalItem<AccessException[]>('access_exceptions', [])
    setLocalItem('access_exceptions', current.map(e => (e.id === id ? { ...e, revoked: true } : e)))
    await this.logActivity({ action: 'revoke_access', entity_type: 'access_exception', entity_id: id })
    return true
  },

  // ─── ORG STRUCTURE (org_units) ─────────────────────────────────────────────
  async getOrgUnits(): Promise<OrgUnit[]> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { data, error } = await supabase.from('org_units').select('*').order('order_index', { ascending: true })
      if (error) console.error('Supabase getOrgUnits error:', error)
      if (!error && data) return data as OrgUnit[]
      // Supabase konfiqurasiyalıdırsa xəta halında mock/localStorage-a DÜŞMÜRÜK —
      // köhnə demo data real data kimi görünməsin (boş nəticə + yuxarıdakı console.error).
      return []
    }
    return getLocalItem<OrgUnit[]>('org_units', SEED_ORG_UNITS)
  },

  async saveOrgUnit(unit: OrgUnit): Promise<OrgUnit> {
    const orgId = await getCurrentOrgId()
    const sanitized: OrgUnit = {
      ...unit,
      id: ensureUUID(unit.id),
      org_id: orgId,
      parent_id: (unit.parent_id && isUUID(unit.parent_id)) ? unit.parent_id : undefined,
      head_user_id: (unit.head_user_id && isUUID(unit.head_user_id)) ? unit.head_user_id : undefined,
      updated_at: new Date().toISOString()
    }
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const payload: any = {
        ...sanitized,
        parent_id: sanitized.parent_id || null,
        head_user_id: sanitized.head_user_id || null
      }
      const { data, error } = await supabase.from('org_units').upsert(payload).select().single()
      if (error) console.error('Supabase saveOrgUnit error:', error)
      if (!error && data) return data as OrgUnit
    }
    const current = getLocalItem<OrgUnit[]>('org_units', SEED_ORG_UNITS)
    const idx = current.findIndex(u => u.id === sanitized.id)
    if (idx >= 0) {
      current[idx] = sanitized
    } else {
      current.push(sanitized)
    }
    setLocalItem('org_units', current)
    return sanitized
  },

  async deleteOrgUnit(id: string): Promise<boolean> {
    if (isSupabaseConfigured()) {
      const { createClient } = await import('./supabase/client')
      const supabase = createClient()
      const { error } = await supabase.from('org_units').delete().eq('id', id)
      if (!error) return true
    }
    const current = getLocalItem<OrgUnit[]>('org_units', SEED_ORG_UNITS)
    setLocalItem('org_units', current.filter(u => u.id !== id))
    return true
  }
}
