import { scoreTier, toNumber } from '@/lib/format'

export default function ScoreBadge({ score, className = '' }) {
  const n = toNumber(score)
  if (n === null) return null
  const tier = scoreTier(n)
  return (
    <span title={tier.label} className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold border shrink-0 ${tier.badge} ${className}`}>
      {Math.round(n)}/100
    </span>
  )
}
