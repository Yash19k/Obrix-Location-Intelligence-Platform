/** Reading, trimming and comparing analyses. */

import { formatDistance, toNumber } from './format'

export const resultOf = (analysis) => analysis?.result || null
export const scoreOf = (analysis) => toNumber(resultOf(analysis)?.site_readiness_score ?? analysis?.site_readiness_score)

const metaOf = (result, key) => result?.[key] || result?.raw_factors?._meta?.[key] || {}
export const competitionOf = (analysis) => metaOf(resultOf(analysis), 'competition_metrics')
export const roadsOf = (analysis) => metaOf(resultOf(analysis), 'road_hierarchy')

/** Only what chat and reports need. The full result carries a lot of map data. */
export function compactAnalysis(analysis) {
  if (!analysis) return null
  const r = resultOf(analysis) || {}
  return {
    id: analysis.id,
    latitude: analysis.latitude,
    longitude: analysis.longitude,
    business_type: analysis.business_type,
    radius_m: analysis.radius_m,
    result: {
      site_readiness_score: scoreOf(analysis),
      score_breakdown: r.score_breakdown,
      feature_counts: r.feature_counts,
      distance_metrics: metaOf(r, 'distance_metrics'),
      competition_metrics: metaOf(r, 'competition_metrics'),
      road_hierarchy: metaOf(r, 'road_hierarchy'),
      top_positive: r.top_positive,
      top_negative: r.top_negative,
      recommendation: r.recommendation,
    },
  }
}

/** Saved places keep their details as JSON in the description field. */
export function savedMeta(location) {
  const text = location?.description
  if (!text) return {}
  if (text.startsWith('{')) {
    try {
      return JSON.parse(text) || {}
    } catch {
      return {}
    }
  }
  return { text }
}

export const isComparison = (meta) => meta.type === 'comparison' || !!meta.primaryResult

export function savedScore(meta) {
  return toNumber(meta.recScore ?? meta.readiness_score ?? meta.score)
}

function row(label, a, b, { better = 'more', show = (v) => v } = {}) {
  const x = toNumber(a)
  const y = toNumber(b)
  let winner = null
  if (better && x !== null && y !== null && x !== y) winner = (x > y) === (better === 'more') ? 'a' : 'b'
  return { label, a: x === null ? '—' : show(x), b: y === null ? '—' : show(y), winner }
}

/** Everything the comparison window and its PDF show. No winner is claimed on a tie. */
export function compareSites(siteA, siteB) {
  const a = scoreOf(siteA)
  const b = scoreOf(siteB)
  const countsA = resultOf(siteA)?.feature_counts || {}
  const countsB = resultOf(siteB)?.feature_counts || {}
  const partsA = resultOf(siteA)?.score_breakdown || {}
  const partsB = resultOf(siteB)?.score_breakdown || {}
  const compA = competitionOf(siteA)
  const compB = competitionOf(siteB)
  const roadA = roadsOf(siteA)
  const roadB = roadsOf(siteB)
  const outOf100 = (v) => `${v.toFixed(0)}/100`

  const rows = [
    row('Site readiness score', a, b, { show: (v) => `${v.toFixed(1)}/100` }),
    row('Accessibility', partsA.accessibility, partsB.accessibility, { show: outOf100 }),
    row('Population & catchment', partsA.population, partsB.population, { show: outOf100 }),
    row('Commercial activity', partsA.commercial, partsB.commercial, { show: outOf100 }),
    row('Low competition', partsA.competition, partsB.competition, { show: outOf100 }),
    row('Nearest major road', roadA.nearest_major_m, roadB.nearest_major_m, { better: 'less', show: formatDistance }),
    row('Mapped competitors', compA.competitor_count, compB.competitor_count, { better: 'less' }),
    row('Schools', countsA.schools, countsB.schools, { better: null }),
    row('Hospitals', countsA.hospitals, countsB.hospitals, { better: null }),
    row('Restaurants', countsA.restaurants, countsB.restaurants, { better: null }),
  ]

  if (a === null || b === null) {
    return { rows, winner: null, scoreA: a, scoreB: b, title: 'Not enough data to compare', summary: 'One of the two places has no score. Analyse it again.' }
  }
  const gap = Math.abs(a - b)
  if (gap < 3) {
    return {
      rows, winner: null, scoreA: a, scoreB: b,
      title: 'Too close to call',
      summary: `The scores differ by ${gap.toFixed(1)} points, which is within the uncertainty of the map data. Let rent, visibility and a site visit decide.`,
    }
  }
  const winner = a > b ? 'a' : 'b'
  const names = rows.slice(1, 5).filter((r) => r.winner).map((r) => ({ name: r.label.toLowerCase(), winner: r.winner }))
  const ahead = names.filter((n) => n.winner === winner).map((n) => n.name)
  const behind = names.filter((n) => n.winner !== winner).map((n) => n.name)
  const letter = winner.toUpperCase()
  return {
    rows, winner, scoreA: a, scoreB: b,
    title: `Location ${letter} scores higher`,
    summary: `${Math.max(a, b).toFixed(1)} against ${Math.min(a, b).toFixed(1)}.`
      + (ahead.length ? ` It is ahead on ${ahead.join(', ')}.` : '')
      + (behind.length ? ` It is behind on ${behind.join(', ')}.` : ''),
  }
}
