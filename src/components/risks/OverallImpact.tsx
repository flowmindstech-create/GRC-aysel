import { IMPACT_DOMAINS, IMPACT_LEVEL_LABELS, overallImpact } from '@/lib/rcsa-methodology'

type Props = { impacts: Record<string, number | undefined> }

/** Overall impact category — always equals the highest impact category. */
export function OverallImpact({ impacts }: Props) {
  const overall = overallImpact(impacts)
  const drivers = IMPACT_DOMAINS.filter(d => (impacts[d.key] ?? 1) === overall).map(d => d.label)
  return (
    <div className="p-3 rounded-xl border flex items-center justify-between gap-3" style={{ borderColor: 'var(--brand-500)', background: 'var(--muted)' }}>
      <div>
        <p className="text-xs font-semibold" style={{ color: 'var(--foreground)' }}>Overall Impact (highest category)</p>
        <p className="text-[10px] mt-0.5" style={{ color: 'var(--muted-fg)' }}>{drivers.length === IMPACT_DOMAINS.length ? 'All categories' : drivers.join(', ')}</p>
      </div>
      <span className="text-sm font-bold whitespace-nowrap" style={{ color: 'var(--foreground)' }}>{overall} — {IMPACT_LEVEL_LABELS[overall - 1]}</span>
    </div>
  )
}
