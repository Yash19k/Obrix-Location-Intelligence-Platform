import { useEffect } from 'react'
import { Loader2, Zap, Crosshair, RotateCcw, Bookmark, Trash2, ArrowLeftRight, Check, MapPin } from 'lucide-react'
import toast from 'react-hot-toast'
import useMapStore from '@/store/mapStore'
import useLocationStore from '@/store/locationStore'
import { BUSINESS_TYPES, RADIUS_OPTIONS } from '@/constants'
import { formatCoords } from '@/lib/format'
import { isComparison, savedMeta } from '@/lib/analysis'
import useOpenSaved from '@/hooks/useOpenSaved'
import SearchControl from '../map/SearchControl'

const LOCATE_ERRORS = {
  1: 'Your browser blocks access to your location. Allow it in the address bar, or search for a place.',
  2: 'Your location is not available at the moment. Search for a place instead.',
  3: 'Finding your location took too long. Please try again.',
}

export default function LocationSidebar() {
  const {
    selectedLat, selectedLon, businessType, radius, setBusinessType, setRadius, setLocating,
    selectCoordinates, setMapCenter, isAnalyzing, analysisResult, runAnalysis, clearSelection,
    isLocating, startCompareMode, compareMode, isComparing,
  } = useMapStore()

  const hasLocation = selectedLat !== null && selectedLon !== null
  const outdated = analysisResult
    && (analysisResult.business_type !== businessType || analysisResult.radius_m !== radius)
  const locked = isAnalyzing || isComparing

  const handleLocate = () => {
    if (!navigator.geolocation) {
      toast.error(LOCATE_ERRORS[2])
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const lat = Number(coords.latitude.toFixed(6))
        const lon = Number(coords.longitude.toFixed(6))
        selectCoordinates(lat, lon)
        setMapCenter([lat, lon], 15)
        setLocating(false)
      },
      (err) => {
        toast.error(LOCATE_ERRORS[err.code] || LOCATE_ERRORS[2])
        setLocating(false)
      },
      { timeout: 10_000, enableHighAccuracy: true },
    )
  }

  return (
    <div className="flex flex-col h-full bg-white font-sans text-[#08111F]">

      {/* ── Scrollable content ───────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">

        {/* 1. Search Control */}
        <div className="space-y-1">
          <h2 className="text-sm font-extrabold text-[#08111F]">Choose a place</h2>
          <SearchControl />
        </div>

        <div className="border-t border-[#DDE3EC]" />

        {/* 2. Coordinate display */}
        {hasLocation ? (
          <div className="rounded-2xl border border-[#315CF5]/30 bg-[#E9EFFF]/60 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#315CF5] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" /> Selected place
              </p>
              <button onClick={clearSelection} aria-label="Remove the pin" title="Remove the pin" className="text-[#5D6675] hover:text-[#08111F] p-1 -m-1 cursor-pointer">
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs font-mono font-bold text-[#08111F]">{formatCoords(selectedLat, selectedLon, 5)}</p>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-[#DDE3EC] bg-[#F6F8FC] p-4 text-center">
            <div className="w-9 h-9 rounded-xl bg-white border border-[#DDE3EC] text-[#315CF5] flex items-center justify-center mx-auto mb-2 shadow-2xs">
              <MapPin className="w-4 h-4" />
            </div>
            <p className="text-xs text-[#5D6675] font-medium leading-relaxed">
              Click anywhere on the map<br />or search to select a location pin
            </p>
          </div>
        )}

        {/* 3. Business Type Selector 2x2 Grid */}
        <div className="space-y-2">
          <h2 className="text-sm font-extrabold text-[#08111F]">
            Business type
          </h2>
          <div className="grid grid-cols-2 gap-2.5">
            {BUSINESS_TYPES.map((bt) => {
              const isSelected = businessType === bt.value
              const labelName = bt.label.split(' / ')[0]
              const imageSrc = bt.image

              return (
                <button
                  key={bt.value}
                  type="button"
                  onClick={() => setBusinessType(bt.value)}
                  disabled={locked}
                  aria-pressed={isSelected}
                  className={`relative flex flex-col items-center justify-between p-3.5 rounded-2xl border text-center transition-all duration-200 cursor-pointer select-none group min-h-[104px] disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#315CF5]/20 ${
                    isSelected
                      ? 'bg-[#F3F6FF] border-[1.5px] border-[#315CF5] shadow-2xs ring-2 ring-[#315CF5]/10'
                      : 'bg-white border-[#DDE3EC] hover:border-[#315CF5]/35 hover:bg-[#F8FAFF] hover:-translate-y-0.5 hover:shadow-sm'
                  }`}
                >
                  {/* Selected Checkmark Indicator */}
                  {isSelected ? (
                    <div className="absolute top-2.5 right-2.5 w-4 h-4 rounded-full bg-[#315CF5] flex items-center justify-center shadow-2xs z-10">
                      <Check className="w-2.5 h-2.5 text-white stroke-[3.5]" />
                    </div>
                  ) : (
                    <div className="absolute top-2.5 right-2.5 w-4 h-4 rounded-full border border-[#DDE3EC] opacity-0 group-hover:opacity-100 transition-opacity z-10" />
                  )}

                  {/* 3D Business Store Illustration */}
                  <div className="my-auto py-1 flex items-center justify-center w-full">
                    <img
                      src={imageSrc}
                      alt={labelName}
                      className="h-14 sm:h-16 w-auto max-w-[85px] object-contain select-none transition-transform duration-200 group-hover:scale-[1.04]"
                    />
                  </div>

                  {/* Business Type Label */}
                  <span
                    className={`text-xs font-sans leading-tight transition-colors duration-150 ${
                      isSelected
                        ? 'text-[#315CF5] font-extrabold'
                        : 'text-[#5D6675] font-semibold group-hover:text-[#08111F]'
                    }`}
                  >
                    {labelName}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* 4. Radius options */}
        <div className="space-y-2">
          <h2 className="text-sm font-extrabold text-[#08111F]">
            Search radius
          </h2>
          <div className="grid grid-cols-5 gap-1.5">
            {RADIUS_OPTIONS.map((ro) => (
              <button
                key={ro.value}
                onClick={() => setRadius(ro.value)}
                disabled={locked}
                aria-pressed={radius === ro.value}
                className={`py-2 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                  radius === ro.value
                    ? 'bg-[#315CF5] text-white shadow-xs'
                    : 'bg-[#F6F8FC] border border-[#DDE3EC] text-[#5D6675] hover:text-[#08111F] hover:bg-white'
                }`}
              >
                {ro.label}
              </button>
            ))}
          </div>
        </div>

        {/* 5. Saved Bookmarks Section */}
        <BookmarksSection />
      </div>

      {/* ── Action buttons — pinned to bottom ────────────────────────────── */}
      <div className="px-5 pb-5 pt-3 space-y-2 border-t border-[#DDE3EC] bg-[#F6F8FC] flex-shrink-0">

        <button
          id="analyze-location-btn"
          onClick={runAnalysis}
          disabled={!hasLocation || locked || compareMode}
          className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl text-sm font-extrabold text-white bg-[#315CF5] hover:bg-[#2448D8] shadow-md transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer active:scale-[0.98]"
        >
          {isAnalyzing
            ? <><Loader2 className="w-4 h-4 animate-spin" /> Analyzing…</>
            : <><Zap className="w-4 h-4 fill-current" /> {outdated ? 'Update analysis' : 'Analyze location'}</>}
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={startCompareMode}
            disabled={compareMode || locked}
            className="flex items-center justify-center gap-1.5 px-2 py-2.5 rounded-xl text-xs font-bold bg-[#E9EFFF] border border-[#315CF5]/30 text-[#315CF5] hover:bg-[#315CF5] hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-all cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4" /> Compare two
          </button>
          <button
            onClick={handleLocate}
            disabled={isLocating || locked || compareMode}
            className="flex items-center justify-center gap-1.5 px-2 py-2.5 rounded-xl text-xs font-bold bg-white border border-[#DDE3EC] text-[#5D6675] hover:bg-[#E9EFFF] hover:text-[#315CF5] disabled:opacity-40 disabled:pointer-events-none transition-all cursor-pointer"
          >
            {isLocating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crosshair className="w-4 h-4" />}
            {isLocating ? 'Locating…' : 'My location'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Saved places ─────────────────────────────────────────────────────────────

function BookmarksSection() {
  const { savedLocations, fetchLocations, deleteLocation } = useLocationStore()
  const openSaved = useOpenSaved()
  const places = savedLocations.filter((loc) => !isComparison(savedMeta(loc)))

  useEffect(() => {
    fetchLocations()
  }, [fetchLocations])

  if (places.length === 0) return null

  const remove = async (loc) => {
    if (!window.confirm(`Delete "${loc.name}"?`)) return
    const res = await deleteLocation(loc.id)
    if (!res.success) toast.error(res.error)
  }

  return (
    <div className="space-y-2 pt-4 border-t border-[#DDE3EC]">
      <h2 className="text-sm font-extrabold text-[#08111F] flex items-center gap-1.5">
        <Bookmark className="w-3.5 h-3.5 text-[#315CF5]" /> Saved places
      </h2>
      <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
        {places.map((loc) => (
          <li key={loc.id} className="group flex items-center rounded-xl bg-[#F6F8FC] border border-[#DDE3EC] hover:bg-[#E9EFFF]/60 hover:border-[#315CF5]/30 transition-all">
            <button onClick={() => openSaved(loc)} className="min-w-0 flex-1 text-left p-2.5 cursor-pointer">
              <span className="block text-xs font-bold text-[#08111F] truncate">{loc.name}</span>
              <span className="block text-[11px] text-[#5D6675] font-mono truncate">{formatCoords(loc.latitude, loc.longitude, 3)}</span>
            </button>
            <button
              onClick={() => remove(loc)}
              aria-label={`Delete ${loc.name}`}
              className="lg:opacity-0 group-hover:opacity-100 focus:opacity-100 p-2.5 text-[#8A94A3] hover:text-red-600 transition-opacity cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
