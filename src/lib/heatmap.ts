import type { Risk } from '@/types'

const isScore = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 5

// Risks counted per "likelihood-impact" cell, using inherent rating (falls back to base L/I).
// Risks without a valid 1-5 rating are counted as unrated, not dropped silently.
export function countHeatmap(risks: Risk[]): { cells: Map<string, number>; plotted: number; unrated: number } {
  const cells = new Map<string, number>()
  let unrated = 0
  for (const r of risks) {
    const l = r.inherent_likelihood ?? r.likelihood
    const i = r.inherent_impact ?? r.impact
    if (!isScore(l) || !isScore(i)) { unrated++; continue }
    const key = `${l}-${i}`
    cells.set(key, (cells.get(key) ?? 0) + 1)
  }
  return { cells, plotted: risks.length - unrated, unrated }
}
