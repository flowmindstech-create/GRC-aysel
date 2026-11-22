import { describe, it, expect } from 'vitest'
import { countHeatmap } from './heatmap'
import type { Risk } from '@/types'

const r = (p: Partial<Risk>) => p as Risk

describe('countHeatmap', () => {
  it('counts by inherent rating, falls back to base L/I, and flags invalid ones as unrated', () => {
    const { cells, plotted, unrated } = countHeatmap([
      r({ likelihood: 2, impact: 3 }),
      r({ likelihood: 1, impact: 1, inherent_likelihood: 2, inherent_impact: 3 }),
      r({ likelihood: 0, impact: 4 }),
      r({ likelihood: null as unknown as number, impact: 4 }),
      r({ likelihood: 5, impact: 5 }),
    ])
    expect(cells.get('2-3')).toBe(2)
    expect(cells.get('5-5')).toBe(1)
    expect(plotted).toBe(3)
    expect(unrated).toBe(2)
  })
})
