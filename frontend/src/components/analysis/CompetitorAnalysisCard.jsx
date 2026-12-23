import { Users, MapPin } from 'lucide-react'
import { formatDistance } from '@/lib/format'

const LEVELS = {
  Low: 'text-[#217A40] bg-[#E7F7E9] border-[#43B96B]/30',
  Medium: 'text-amber-800 bg-[#FEF3C7] border-amber-300',
  High: 'text-red-700 bg-[#FEE2E2] border-red-200',
}

export default function CompetitorAnalysisCard({ competition }) {
  const { competitor_count: count, competition_level: level, competitor_label: label, competitors = [] } = competition || {}
  if (count == null) return null

  return (
    <section className="rounded-2xl border border-[#DDE3EC] bg-white p-4 space-y-3 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#08111F]">
          <Users className="w-4 h-4 text-red-500" />
          {count} mapped {count === 1 ? 'competitor' : 'competitors'}
        </h3>
        {level && <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${LEVELS[level] || LEVELS.Medium}`}>{level} competition</span>}
      </div>

      {competitors.length > 0 && (
        <ul className="space-y-1 max-h-40 overflow-y-auto pr-1">
          {competitors.map((c, i) => (
            <li key={i} className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-[#F6F8FC] border border-[#DDE3EC]">
              <span className="flex items-center gap-1.5 min-w-0">
                <MapPin className="w-3.5 h-3.5 text-red-500 shrink-0" />
                <span className="truncate font-medium">{c.name}</span>
              </span>
              <span className="text-[11px] text-[#5D6675] font-mono shrink-0 ml-2">{formatDistance(c.distance_m)}</span>
            </li>
          ))}
        </ul>
      )}

      <p className="text-[11px] text-[#5D6675] leading-relaxed">
        OpenStreetMap misses many small {label || 'shops'} in India. Expect more of them than shown here, and check on site.
      </p>
    </section>
  )
}
