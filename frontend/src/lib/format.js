/** Small formatting helpers shared by every page. */

import { BUSINESS_TYPES } from '@/constants'

export function toNumber(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** 23.0225, 72.5714 -> "23.0225° N, 72.5714° E" (and S/W where it applies). */
export function formatCoords(lat, lon, digits = 4) {
  const a = toNumber(lat)
  const b = toNumber(lon)
  if (a === null || b === null) return 'Unknown location'
  return `${Math.abs(a).toFixed(digits)}° ${a < 0 ? 'S' : 'N'}, ${Math.abs(b).toFixed(digits)}° ${b < 0 ? 'W' : 'E'}`
}

export function formatDistance(metres) {
  const m = toNumber(metres)
  if (m === null) return '—'
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`
}

export function formatDate(value) {
  const date = value ? new Date(value) : null
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : '—'
}

export function businessLabel(type) {
  if (!type) return 'Site'
  const known = BUSINESS_TYPES.find((b) => b.value === type)
  return known ? known.label.split(' / ')[0] : type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/** One set of score bands, used by every badge in the app. */
const TIERS = [
  { min: 80, label: 'Excellent', color: '#2E9E55', badge: 'bg-[#E7F7E9] text-[#217A40] border-[#43B96B]/30' },
  { min: 60, label: 'Good', color: '#315CF5', badge: 'bg-[#E9EFFF] text-[#315CF5] border-[#315CF5]/30' },
  { min: 40, label: 'Fair', color: '#D97706', badge: 'bg-[#FEF3C7] text-amber-800 border-amber-300' },
  { min: -Infinity, label: 'Poor', color: '#EF4444', badge: 'bg-[#FEE2E2] text-red-700 border-red-200' },
]

export function scoreTier(score) {
  const n = toNumber(score)
  return n === null ? null : TIERS.find((t) => n >= t.min)
}

export const GRADE_STYLE = {
  A: 'bg-[#E7F7E9] border-[#43B96B]/30 text-[#217A40]',
  B: 'bg-[#E9EFFF] border-[#315CF5]/30 text-[#315CF5]',
  C: 'bg-[#FEF3C7] border-amber-300 text-amber-800',
  D: 'bg-[#FEE2E2] border-red-200 text-red-700',
}
