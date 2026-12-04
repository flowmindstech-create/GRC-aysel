'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { MOCK_VENDORS } from '@/lib/seed-data'
import { db } from '@/lib/db'
import type { Vendor, VendorStatus, VendorCategory } from '@/types'
import { levelLabel } from '@/lib/labels'
import { assessInherent, normalizeImpacts } from '@/lib/rcsa-methodology'
import { ScoreChip } from '@/components/shared/ScoreChip'
import { toast } from 'sonner'
import { RiskLevelBadge, VendorStatusBadge } from '@/components/shared/Badges'
import { PageHeader } from '@/components/shared/PageHeader'
import { format, formatDistanceToNow, isPast } from 'date-fns'
import {
  Plus, Search, FileText, AlertTriangle, CheckCircle, Calendar,
  Mail, ExternalLink, MoreHorizontal, ChevronDown,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { ExportMenu } from '@/components/shared/ExportMenu'
import type { ExportColumn } from '@/lib/export'
import { usePermissions } from '@/hooks/usePermissions'

const VENDOR_EXPORT_COLUMNS: ExportColumn<Vendor>[] = [
  { key: 'name', label: 'Vendor', value: v => v.name },
  { key: 'category', label: 'Category', value: v => v.category },
  { key: 'likelihood', label: 'Probability', value: v => v.likelihood ?? '' },
  { key: 'impact', label: 'Overall Impact', value: v => vendorRisk(v)?.impact ?? '' },
  { key: 'risk_score', label: 'Inherent Score', value: v => vendorRisk(v)?.score ?? '' },
  { key: 'level', label: 'Inherent Risk', value: v => levelLabel(vendorRisk(v)?.level) },
  { key: 'status', label: 'Status', value: v => v.status },
  { key: 'contact_name', label: 'Contact', value: v => v.contact_name ?? '' },
  { key: 'contact_email', label: 'Email', value: v => v.contact_email ?? '' },
  { key: 'contract_renewal', label: 'Contract Renewal', value: v => v.contract_renewal ?? '' },
]
import { VendorFormDialog } from './VendorFormDialog'

// null until the vendor is scored with the risk matrix (older rows hold a 0-100 score)
const vendorRisk = (v: Vendor) => v.likelihood == null ? null : assessInherent(v.likelihood, normalizeImpacts(v.impacts))
const isHighRisk = (v: Vendor): boolean => ['high', 'critical'].includes(vendorRisk(v)?.level ?? '')
const averageScore = (vendors: Vendor[]): number | string => {
  const scores = vendors.flatMap(v => vendorRisk(v)?.score ?? [])
  return scores.length ? Math.round(scores.reduce((sum, n) => sum + n, 0) / scores.length) : '—'
}

function VendorRisk({ vendor }: { vendor: Vendor }) {
  const risk = vendorRisk(vendor)
  if (!risk) return <span className="text-xs" style={{ color: 'var(--muted-fg)' }}>Not assessed</span>
  return <div className="flex items-center gap-2"><ScoreChip score={risk.score} level={risk.level} /><RiskLevelBadge level={risk.level} /></div>
}

function getRandomAiSummary(vendorName: string) {
  const summaries = [
    `${vendorName} risk profile has been recalculated. General security compliance matches targets. Highly responsive security team.`,
    `${vendorName} has recently updated their privacy policy. No severe exposure found, but compliance certification is pending.`,
    `${vendorName} is fully aligned with industry best practices. Minor recommendations logged for key rotation policies.`,
  ]
  return summaries[Math.floor(Math.random() * summaries.length)]
}

export function VendorTable() {
  const { isSuperAdmin } = usePermissions()
  const [vendors, setVendors] = useState<Vendor[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<VendorStatus | 'all'>('all')
  const [cardFilter, setCardFilter] = useState<'all' | 'high_risk' | 'renewals'>('all')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editVendor, setEditVendor] = useState<Vendor | null>(null)
  const [loadingAi, setLoadingAi] = useState<string | null>(null) // contains vendorId

  useEffect(() => {
    async function load() {
      const data = await db.getVendors()
      setVendors(data)
    }
    load()
  }, [])

  const filtered = vendors.filter(v => {
    const ms = (v.name ?? '').toLowerCase().includes(search.toLowerCase())
    const mst = statusFilter === 'all' || v.status === statusFilter
    const mc =
      cardFilter === 'all' ? true
      : cardFilter === 'high_risk' ? isHighRisk(v)
      : !!(v.contract_renewal && !isPast(new Date(v.contract_renewal)))
    return ms && mst && mc
  })

  const saveOrNotify = async (vendor: Vendor): Promise<Vendor | null> => {
    try {
      return await db.saveVendor(vendor)
    } catch (error: unknown) {
      console.error('saveVendor failed:', error)
      toast.error('Could not save the vendor. Please try again.')
      return null
    }
  }

  const handleSave = async (vendor: Vendor) => {
    const saved = await saveOrNotify(vendor)
    if (!saved) return
    setVendors(prev => {
      const idx = prev.findIndex(v => v.id === saved.id)
      if (idx >= 0) {
        const next = [...prev]; next[idx] = saved; return next
      }
      return [saved, ...prev]
    })
    setShowForm(false)
    setEditVendor(null)
  }

  const handleRegenerateAi = async (vendor: Vendor) => {
    setLoadingAi(vendor.id)
    await new Promise(r => setTimeout(r, 1200))
    const updated = {
      ...vendor,
      ai_summary: getRandomAiSummary(vendor.name)
    }
    const saved = await saveOrNotify(updated)
    if (saved) setVendors(prev => prev.map(v => v.id === saved.id ? saved : v))
    setLoadingAi(null)
  }

  return (
    <div>
      <PageHeader
        title="Vendor Risk Management"
        subtitle={`${vendors.length} vendors · ${vendors.filter(v => isHighRisk(v)).length} high / very high risk`}
        actions={
          <button onClick={() => setShowForm(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white bg-sky-500 hover:bg-sky-600 shadow-lg shadow-sky-500/20">
            <Plus className="w-4 h-4" /> Add Vendor
          </button>
        }
      />

      {/* Stats — clickable filters */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        {([
          { label: 'Total Vendors', value: vendors.length, color: 'text-sky-400', filter: 'all' },
          { label: 'High / Very High Risk', value: vendors.filter(v => isHighRisk(v)).length, color: 'text-red-500', filter: 'high_risk' },
          { label: 'Avg Risk Score (1-25)', value: averageScore(vendors), color: 'text-orange-500', filter: 'all' },
          { label: 'Renewals < 90d', value: vendors.filter(v => v.contract_renewal && !isPast(new Date(v.contract_renewal))).length, color: 'text-yellow-500', filter: 'renewals' },
        ] as const).map(s => {
          const active = cardFilter === s.filter && s.filter !== 'all'
          return (
          <button key={s.label} type="button" onClick={() => setCardFilter(s.filter)} aria-pressed={active}
            className="card p-4 text-left cursor-pointer transition-all hover:-translate-y-0.5"
            style={active ? { boxShadow: '0 0 0 2px rgba(220,38,38,0.5)' } : undefined}>
            <p className={cn('text-2xl font-black', s.color)}>{s.value}</p>
            <p className="text-xs mt-1" style={{ color: 'var(--muted-fg)' }}>{s.label}</p>
            {active && <p className="text-[10px] mt-1 font-semibold text-red-500">● Filter active</p>}
          </button>
          )
        })}
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 mb-5">
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl flex-1 max-w-80"
          style={{ background: 'var(--card)', border: '1px solid var(--border)' }}>
          <Search className="w-4 h-4" style={{ color: 'var(--muted-fg)' }} />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search vendors…" className="flex-1 text-sm bg-transparent outline-none"
            style={{ color: 'var(--foreground)' }} />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as VendorStatus | 'all')}
          className="px-3 py-2 rounded-xl text-xs font-medium outline-none cursor-pointer"
          style={{ background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--foreground)' }}>
          {['all','active','inactive','under_review','terminated'].map(s => (
            <option key={s} value={s}>{s === 'all' ? 'All Status' : s.replace('_', ' ')}</option>
          ))}
        </select>
        <ExportMenu columns={VENDOR_EXPORT_COLUMNS} rows={filtered} filename="vendors" title="Vendor Register" />
      </div>

      {/* Vendor cards */}
      <div className="space-y-3">
        <AnimatePresence>
          {filtered.map((vendor, i) => (
            <motion.div key={vendor.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ delay: i * 0.06 }}
              className="card overflow-hidden">
              {/* Card header */}
              <button
                className="w-full flex items-center gap-4 px-5 py-4 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
                onClick={() => setExpanded(expanded === vendor.id ? null : vendor.id)}>
                {/* Avatar */}
                <div className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-black text-white shrink-0"
                  style={{ background: `hsl(${vendor.name.charCodeAt(0) * 6 % 360}, 70%, 45%)` }}>
                  {vendor.name.slice(0, 2).toUpperCase()}
                </div>

                {/* Name + meta */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold" style={{ color: 'var(--foreground)' }}>{vendor.name}</p>
                    <VendorStatusBadge status={vendor.status} />
                  </div>
                  <div className="flex items-center gap-4 mt-1 text-[11px]" style={{ color: 'var(--muted-fg)' }}>
                    <span className="capitalize">{vendor.category.replace('_',' ')}</span>
                    {vendor.contract_renewal && (
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        Renews {format(new Date(vendor.contract_renewal), 'dd MMM yyyy')}
                      </span>
                    )}
                  </div>
                </div>

                {/* Risk score */}
                <div className="w-40 shrink-0">
                  <p className="text-[10px] font-semibold mb-1" style={{ color: 'var(--muted-fg)' }}>Inherent Risk</p>
                  <VendorRisk vendor={vendor} />
                </div>

                <ChevronDown className={cn('w-4 h-4 shrink-0 transition-transform', { 'rotate-180': expanded === vendor.id })}
                  style={{ color: 'var(--muted-fg)' }} />
              </button>

              {/* Expanded details */}
              {expanded === vendor.id && (
                <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }}
                  className="border-t overflow-hidden" style={{ borderColor: 'var(--border)' }}>
                  <div className="p-5 space-y-4">
                    {/* Contact */}
                    <div className="flex items-center gap-6 text-sm">
                      {vendor.contact_name && (
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-sky-500 flex items-center justify-center text-white text-[10px] font-bold">
                            {vendor.contact_name[0]}
                          </div>
                          <span style={{ color: 'var(--foreground)' }}>{vendor.contact_name}</span>
                        </div>
                      )}
                      {vendor.contact_email && (
                        <a href={`mailto:${vendor.contact_email}`}
                          className="flex items-center gap-1.5 text-xs text-sky-500 hover:text-sky-400">
                          <Mail className="w-3.5 h-3.5" />{vendor.contact_email}
                        </a>
                      )}
                    </div>

                    {/* Security assessment note */}
                    {vendor.ai_summary && (
                      <div className="p-4 rounded-xl border"
                        style={{ background: 'linear-gradient(135deg, #0c2d4e10, #0a192910)', borderColor: '#0ea5e930' }}>
                        <div className="flex items-center gap-2 mb-2">
                          <FileText className="w-3.5 h-3.5 text-sky-400" />
                          <p className="text-xs font-semibold text-sky-400">Security Assessment</p>
                        </div>
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--muted-fg)' }}>{vendor.ai_summary}</p>
                      </div>
                    )}

                    {/* Actions */}
                    <div className="flex gap-2">
                      <button className="px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-500 text-white hover:bg-sky-600">
                        Security Questionnaire
                      </button>
                      <button onClick={() => handleRegenerateAi(vendor)} disabled={loadingAi === vendor.id}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-1 disabled:opacity-60"
                        style={{ borderColor: 'var(--border)', color: 'var(--foreground)' }}>
                        <FileText className="w-3.5 h-3.5 text-sky-500" />
                        {loadingAi === vendor.id ? 'Updating...' : 'Regenerate Summary'}
                      </button>
                      {isSuperAdmin && <button onClick={() => { setEditVendor(vendor); setShowForm(true) }}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border hover:bg-black/5 dark:hover:bg-white/5"
                        style={{ borderColor: 'var(--border)', color: 'var(--foreground)' }}>
                        Edit Vendor
                      </button>}
                    </div>
                  </div>
                </motion.div>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {showForm && (
        <VendorFormDialog
          vendor={editVendor}
          onClose={() => { setShowForm(false); setEditVendor(null) }}
          onSave={handleSave}
        />
      )}
    </div>
  )
}

