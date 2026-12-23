import { useMemo } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import useMapStore from '@/store/mapStore'
import { placeGroup, PLACE_GROUPS } from '@/constants'

/** Explains the dots on the map and can hide them. */
export default function PlacesLegend() {
  const { analysisResult, showPlaces, togglePlaces, compareMode } = useMapStore()
  const groups = useMemo(() => {
    const present = new Set((analysisResult?.result?.nearby || []).map((p) => placeGroup(p.category, analysisResult.business_type)))
    return Object.entries(PLACE_GROUPS).filter(([key]) => present.has(key))
  }, [analysisResult])

  if (compareMode || groups.length === 0) return null
  return (
    <div className="hidden sm:block absolute bottom-8 left-4 z-[2500] bg-white/95 border border-[#DDE3EC] rounded-xl shadow-md px-3 py-2.5 text-[11px] font-sans">
      <button onClick={togglePlaces} aria-pressed={showPlaces} className="flex items-center gap-1.5 font-bold text-[#08111F] hover:text-[#315CF5] cursor-pointer">
        {showPlaces ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
        {showPlaces ? 'Hide places' : 'Show places'}
      </button>
      {showPlaces && (
        <ul className="mt-2 space-y-1 text-[#5D6675] font-medium">
          {groups.map(([key, { label, color }]) => (
            <li key={key} className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} /> {label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
