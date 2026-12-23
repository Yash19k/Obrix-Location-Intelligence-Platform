import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { ArrowLeftRight, Bookmark, Building2, Calendar, Loader2, MapPin, Trash2 } from 'lucide-react'
import useLocationStore from '@/store/locationStore'
import analysisService from '@/services/analysisService'
import useOpenSaved from '@/hooks/useOpenSaved'
import LocationComparisonModal from '@/components/analysis/LocationComparisonModal'
import Spinner from '@/components/ui/Spinner'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import ErrorNote from '@/components/ui/ErrorNote'
import ScoreBadge from '@/components/ui/ScoreBadge'
import AnalyzeLink from '@/components/ui/AnalyzeLink'
import { apiError } from '@/lib/apiError'
import { isComparison, savedMeta, savedScore } from '@/lib/analysis'
import { businessLabel, formatCoords, formatDate } from '@/lib/format'

export default function SavedLocations() {
  const { savedLocations, fetchLocations, deleteLocation, isLoading, error } = useLocationStore()
  const openSaved = useOpenSaved()
  const [comparison, setComparison] = useState(null)
  const [openingId, setOpeningId] = useState(null)

  useEffect(() => {
    fetchLocations()
  }, [fetchLocations])

  const open = async (loc) => {
    const meta = savedMeta(loc)
    if (!isComparison(meta)) {
      openSaved(loc)
      return
    }
    if (meta.primaryResult) {
      setComparison({ siteA: meta.primaryResult, siteB: meta.secondaryResult })
      return
    }
    setOpeningId(loc.id)
    try {
      const [a, b] = await Promise.all([analysisService.get(meta.a_id), analysisService.get(meta.b_id)])
      setComparison({ siteA: a.data, siteB: b.data })
    } catch (err) {
      toast.error(apiError(err, 'Could not open this comparison.'))
    } finally {
      setOpeningId(null)
    }
  }

  const remove = async (loc) => {
    if (!window.confirm(`Delete "${loc.name}"?`)) return
    const res = await deleteLocation(loc.id)
    if (!res.success) toast.error(res.error)
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto font-sans">
      <PageHeader icon={Bookmark} title="Saved locations" text="Places and comparisons you saved. Open one to see its result again." action={<AnalyzeLink />} />
      <ErrorNote message={error} onRetry={fetchLocations} />

      {isLoading && savedLocations.length === 0 ? (
        <div className="py-20 flex justify-center"><Spinner size="lg" /></div>
      ) : savedLocations.length === 0 && !error ? (
        <EmptyState icon={Bookmark} title="Nothing saved yet" text="Analyze a place on the map and choose “Save” to find it here again." action={<AnalyzeLink />} />
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {savedLocations.map((loc) => {
            const meta = savedMeta(loc)
            const pair = isComparison(meta)
            const Icon = openingId === loc.id ? Loader2 : pair ? ArrowLeftRight : Building2
            const text = meta.text || (pair ? loc.address : '')
            return (
              <li key={loc.id} className="relative rounded-2xl bg-white border border-[#DDE3EC] hover:border-[#315CF5]/40 hover:shadow-md transition-all shadow-2xs">
                <button onClick={() => open(loc)} className="w-full text-left p-5 pb-12 space-y-3 cursor-pointer rounded-2xl">
                  <span className="flex items-start justify-between gap-2">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="w-9 h-9 rounded-xl bg-[#E9EFFF] text-[#315CF5] flex items-center justify-center shrink-0">
                        <Icon className={`w-4 h-4 ${openingId === loc.id ? 'animate-spin' : ''}`} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-[#315CF5]">{pair ? 'Comparison' : businessLabel(meta.business_type)}</span>
                        <span className="block text-sm font-extrabold text-[#08111F] truncate">{loc.name}</span>
                      </span>
                    </span>
                    <ScoreBadge score={savedScore(meta)} />
                  </span>
                  {text && <span className="block text-xs text-[#5D6675] line-clamp-2">{text}</span>}
                  <span className="flex items-center gap-1 font-mono font-bold text-[11px] text-[#5D6675]">
                    <MapPin className="w-3.5 h-3.5 text-[#315CF5]" /> {formatCoords(loc.latitude, loc.longitude)}
                  </span>
                </button>
                <div className="absolute bottom-3 left-5 right-3 flex items-center justify-between text-[11px] text-[#5D6675]">
                  <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> {formatDate(loc.created_at)}</span>
                  <button onClick={() => remove(loc)} aria-label={`Delete ${loc.name}`} className="p-1.5 text-[#8A94A3] hover:text-red-600 hover:bg-[#FEE2E2] rounded-lg cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <LocationComparisonModal isOpen={!!comparison} onClose={() => setComparison(null)} siteA={comparison?.siteA} siteB={comparison?.siteB} alreadySaved />
    </div>
  )
}
