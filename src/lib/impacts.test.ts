import { describe, it, expect } from 'vitest'
import { IMPACT_DOMAINS, assessInherent, normalizeImpacts, overallImpact, riskImpacts, inherentLevelWord } from './rcsa-methodology'
import { levelLabel } from './labels'

describe('impact categories', () => {
  it('has one operational category and no HSE / business process split', () => {
    const keys = IMPACT_DOMAINS.map(d => d.key)
    expect(keys.filter(k => k === 'operational')).toHaveLength(1)
    expect(keys).not.toContain('hse')
    expect(keys).not.toContain('business_process')
  })
  it('reads legacy split values as their maximum', () => {
    expect(normalizeImpacts({ hse: 5, business_process: 2, financial: 1 })).toEqual({ operational: 5, financial: 1 })
    expect(riskImpacts({ operational_impact: 1, hse_impact: 4, business_process_impact: 2 }).operational).toBe(4)
  })
  it('lets a saved operational value be lowered again', () => {
    expect(normalizeImpacts({ operational: 2, hse: 5 })).toEqual({ operational: 2 })
    expect(riskImpacts({ operational_impact: 2, hse_impact: 2, business_process_impact: 2 }).operational).toBe(2)
  })
  it('overall impact equals the highest category', () => {
    expect(overallImpact({ financial: 2, operational: 4, strategy: undefined })).toBe(4)
    expect(overallImpact({})).toBe(1)
  })
  it('scores vendors with the same matrix and max-impact rule as risks', () => {
    expect(assessInherent(4, { financial: 5 })).toEqual({ impact: 5, score: 20, level: 'critical' })
    expect(assessInherent(1, { financial: 5 }).level).toBe('medium')
  })
  it('shows the stored critical level as Very High', () => {
    expect(levelLabel('critical')).toBe('Very High')
    expect(inherentLevelWord('critical')).toBe('Very High')
  })
})
