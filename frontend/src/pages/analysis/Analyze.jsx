import { ArrowLeftRight, Loader2, MousePointerClick, PanelRightOpen, X } from 'lucide-react'
import useMapStore from '@/store/mapStore'
import MapView from '@/components/map/MapView'
import MapStyleControl from '@/components/map/MapStyleControl'
import PlacesLegend from '@/components/map/PlacesLegend'
import LocationSidebar from '@/components/analysis/LocationSidebar'
import AnalysisPanel from '@/components/analysis/AnalysisPanel'
import LocationComparisonModal from '@/components/analysis/LocationComparisonModal'
import { businessLabel, formatDistance } from '@/lib/format'

function CompareBanner() {
  const { compareStep, isComparing, compareError, comparePin, compareAt, locationA, businessType, radius, exitCompareMode } = useMapStore()
  const type = businessLabel(locationA?.business_type || businessType)
  const range = formatDistance(locationA?.radius_m || radius)
  const letter = compareStep === 'select_a' ? 'A' : 'B'

  return (
    <div className="absolute top-16 sm:top-4 left-4 right-4 sm:right-auto sm:max-w-md z-[2900] flex items-center gap-3 px-4 py-2.5 bg-white/95 border border-[#315CF5]/40 rounded-2xl shadow-xl text-xs font-sans">
      <div className="p-1.5 rounded-lg bg-[#E9EFFF] text-[#315CF5]">
        {isComparing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowLeftRight className="w-4 h-4" />}
      </div>
      <div className="min-w-0" role="status">
        <div className="font-extrabold text-[#08111F]">
          Compare two places
          <span className="ml-2 font-medium text-[#5D6675]">{type}, {range}</span>
        </div>
        {compareError ? (
          <p className="text-[11px] text-red-700 font-medium">
            {compareError}{' '}
            <button onClick={() => compareAt(...comparePin)} className="font-bold underline cursor-pointer">Try again</button>
          </p>
        ) : (
          <p className="text-[11px] text-[#5D6675]">
            {isComparing ? `Analysing location ${letter}…` : `Click on the map to set location ${letter}.`}
          </p>
        )}
      </div>
      <button onClick={exitCompareMode} aria-label="Stop comparing" className="p-1 text-[#8A94A3] hover:text-[#08111F] cursor-pointer">
        <X className="w-4 h-4" />
      </button>
    </div>
  )
}

export default function Analyze() {
  const {
    showPanel, openPanel, selectedLat, analysisResult, compareMode, compareStep, locationA, locationB, exitCompareMode,
  } = useMapStore()

  return (
    <div className="flex flex-col lg:flex-row h-full overflow-hidden bg-[#F6F8FC] font-sans relative">
      {/* Controls: left on a wide screen, below the map on a phone */}
      <aside className="order-2 lg:order-1 w-full lg:w-[350px] h-[55%] lg:h-full flex-shrink-0 border-t lg:border-t-0 lg:border-r border-[#DDE3EC] bg-white overflow-hidden z-20 flex flex-col">
        <LocationSidebar />
      </aside>

      <div className="order-1 lg:order-2 flex-1 relative overflow-hidden min-w-0 min-h-0 bg-[#F6F8FC]">
        {compareMode && compareStep !== 'complete' && <CompareBanner />}
        <div className="absolute top-4 right-4 z-[3000] flex flex-col items-end gap-2">
          <MapStyleControl />
          {!showPanel && analysisResult && !compareMode && (
            <button
              onClick={openPanel}
              className="flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-xl bg-[#315CF5] text-white shadow-md hover:bg-[#2448D8] cursor-pointer"
            >
              <PanelRightOpen className="w-4 h-4" /> Show result
            </button>
          )}
        </div>
        <MapView />
        <PlacesLegend />
        {!compareMode && selectedLat === null && (
          <div className="absolute bottom-8 inset-x-4 flex justify-center z-[2500] pointer-events-none">
            <div className="flex items-center gap-2.5 px-4 py-2.5 bg-white/95 border border-[#DDE3EC] rounded-full shadow-lg text-xs text-[#08111F] font-bold">
              <MousePointerClick className="w-4 h-4 text-[#315CF5] shrink-0" />
              Click on the map or search to choose a place
            </div>
          </div>
        )}
      </div>

      <LocationComparisonModal
        isOpen={compareMode && compareStep === 'complete' && !!locationA && !!locationB}
        onClose={exitCompareMode}
        siteA={locationA}
        siteB={locationB}
      />

      {/* Result: slides in from the right, covers everything on a phone */}
      <div
        className={`order-3 absolute inset-0 lg:static lg:flex-shrink-0 overflow-hidden lg:border-l border-[#DDE3EC] bg-white lg:transition-[width] duration-300 z-[3500] lg:z-20 h-full ${
          showPanel ? 'lg:w-[430px]' : 'hidden lg:block lg:w-0 lg:border-l-0'
        }`}
      >
        <div className="w-full lg:w-[430px] h-full">{showPanel && <AnalysisPanel />}</div>
      </div>
    </div>
  )
}
