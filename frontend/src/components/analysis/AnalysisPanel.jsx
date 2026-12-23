import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { AlertTriangle, ArrowLeftRight, Bookmark, CheckCircle2, Info, Loader2, MapPin, Sparkles, X } from 'lucide-react'
import useMapStore from '@/store/mapStore'
import useLocationStore from '@/store/locationStore'
import useAiChatStore from '@/store/aiChatStore'
import useReportStore from '@/store/reportStore'
import { BUSINESS_TYPES, FACTOR_META } from '@/constants'
import { competitionOf, isComparison, resultOf, savedMeta, scoreOf } from '@/lib/analysis'
import { businessLabel, formatCoords, formatDistance } from '@/lib/format'
import ScoreRing from './ScoreRing'
import FactorBar from './FactorBar'
import CompetitorAnalysisCard from './CompetitorAnalysisCard'
import ReportButton from './ReportButton'
import ReportViewerModal from '../reports/ReportViewerModal'

function Header({ title, subtitle, onClose }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#DDE3EC] bg-[#F6F8FC] shrink-0">
      <div className="min-w-0">
        <h2 className="text-sm font-extrabold leading-tight">{title}</h2>
        {subtitle && <p className="text-xs text-[#5D6675] mt-0.5 truncate font-medium">{subtitle}</p>}
      </div>
      <button onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-[#5D6675] hover:text-[#08111F] hover:bg-[#E2E8F0] cursor-pointer">
        <X className="w-4 h-4" />
      </button>
    </div>
  )
}

export default function AnalysisPanel() {
  const { analysisResult, isAnalyzing, loadingStored, analysisError, runAnalysis, closePanel, clearSelection } = useMapStore()
  const shell = 'flex flex-col h-full min-h-0 bg-white font-sans text-[#08111F]'

  if (isAnalyzing) {
    return (
      <div className={shell} role="status">
        <Header title={loadingStored ? 'Loading the analysis' : 'Analyzing this place'} onClose={clearSelection} />
        <div className="p-5 space-y-5">
          <p className="flex items-start gap-2.5 text-xs text-[#5D6675] leading-relaxed">
            <Loader2 className="w-4 h-4 text-[#315CF5] animate-spin shrink-0" />
            {loadingStored
              ? 'One moment…'
              : 'Ahmedabad is ready in a second or two. Other places are downloaded from OpenStreetMap first, which can take up to 30 seconds.'}
          </p>
          <div className="h-44 bg-[#F6F8FC] border border-[#DDE3EC] rounded-2xl animate-pulse" />
          <div className="h-28 bg-[#F6F8FC] border border-[#DDE3EC] rounded-2xl animate-pulse" />
          <div className="h-48 bg-[#F6F8FC] border border-[#DDE3EC] rounded-2xl animate-pulse" />
        </div>
      </div>
    )
  }

  if (analysisError) {
    return (
      <div className={shell}>
        <Header title="No result" onClose={closePanel} />
        <div role="alert" className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <p className="text-sm font-medium leading-relaxed max-w-[300px]">{analysisError}</p>
          <button id="retry-analysis-btn" onClick={runAnalysis} className="px-5 py-3 rounded-xl text-xs font-extrabold bg-[#315CF5] hover:bg-[#2448D8] text-white shadow-md cursor-pointer">
            Try again
          </button>
        </div>
      </div>
    )
  }

  if (!resultOf(analysisResult)) return null
  return <Result key={analysisResult.id} analysis={analysisResult} shell={shell} onClose={closePanel} />
}

function Result({ analysis, shell, onClose }) {
  const navigate = useNavigate()
  const compareWithCurrent = useMapStore((s) => s.compareWithCurrent)
  const { saveLocation, isSaving, savedLocations } = useLocationStore()
  const { activeReport, closeReportViewer } = useReportStore()
  const [savedNow, setSavedNow] = useState(false)

  const result = resultOf(analysis)
  const score = scoreOf(analysis)
  const type = BUSINESS_TYPES.find((b) => b.value === analysis.business_type)
  const breakdown = result.score_breakdown || {}
  const factors = Object.keys(FACTOR_META).filter((key) => breakdown[key] != null)
  const source = result.osm_query_meta || {}
  const isSaved = savedNow || savedLocations.some((loc) => {
    const meta = savedMeta(loc)
    return !isComparison(meta) && meta.analysis_id === analysis.id
  })

  const save = async () => {
    const label = businessLabel(analysis.business_type)
    const res = await saveLocation({
      name: `${label} (${Number(analysis.latitude).toFixed(3)}, ${Number(analysis.longitude).toFixed(3)})`,
      latitude: Number(analysis.latitude),
      longitude: Number(analysis.longitude),
      address: '',
      description: JSON.stringify({
        type: 'single',
        analysis_id: analysis.id,
        business_type: analysis.business_type,
        radius_m: analysis.radius_m,
        readiness_score: score,
      }),
    })
    if (res.success) {
      setSavedNow(true)
      toast.success('Saved')
    } else {
      toast.error(res.error)
    }
  }

  const ask = () => {
    useAiChatStore.getState().openChat('single_analysis', analysis)
    navigate('/ask-obrix')
  }

  return (
    <div className={shell}>
      <Header title="Analysis" subtitle={`${type?.icon || ''} ${type?.label || businessLabel(analysis.business_type)} · ${formatDistance(analysis.radius_m)} radius`} onClose={onClose} />

      <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
        <section className="flex flex-col items-center p-5 bg-[#F6F8FC] rounded-2xl border border-[#DDE3EC] shadow-2xs">
          <h3 className="text-sm font-extrabold mb-4">Site readiness score</h3>
          <ScoreRing score={score} size={144} />
          <p className="mt-3 flex items-center gap-1.5 text-xs font-mono font-bold">
            <MapPin className="w-3.5 h-3.5 text-[#315CF5]" /> {formatCoords(analysis.latitude, analysis.longitude, 5)}
          </p>
          {result.recommendation && <p className="mt-3 text-xs text-center leading-relaxed">{result.recommendation}</p>}
          <div className="mt-4 grid grid-cols-2 gap-2 w-full">
            <button
              onClick={save}
              disabled={isSaving || isSaved}
              className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold bg-white border border-[#DDE3EC] hover:bg-[#E9EFFF] disabled:bg-[#E7F7E9] disabled:text-[#217A40] cursor-pointer disabled:cursor-default"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bookmark className="w-3.5 h-3.5" />}
              {isSaved ? 'Saved' : 'Save'}
            </button>
            <button
              onClick={compareWithCurrent}
              className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold bg-[#E9EFFF] text-[#315CF5] border border-[#315CF5]/20 hover:bg-[#315CF5] hover:text-white cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" /> Compare
            </button>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-extrabold">What makes up the score</h3>
          <div className="space-y-3.5 bg-[#F6F8FC] border border-[#DDE3EC] rounded-2xl p-4">
            {factors.map((key, i) => (
              <FactorBar
                key={key}
                label={FACTOR_META[key].label}
                icon={FACTOR_META[key].icon}
                note={FACTOR_META[key].extra ? 'not part of the total' : ''}
                value={breakdown[key]}
                explanation={result.raw_factors?.[key]?.explanation}
                delay={i * 80}
              />
            ))}
          </div>
        </section>

        <FactorList title="Strengths" icon={CheckCircle2} items={result.top_positive} box="border-[#43B96B]/30 bg-[#E7F7E9]" color="text-[#217A40]" />
        <FactorList title="Risks" icon={AlertTriangle} items={result.top_negative} box="border-amber-300 bg-[#FEF3C7]" color="text-amber-800" />

        <CompetitorAnalysisCard competition={competitionOf(analysis)} />

        <section className="p-4 rounded-2xl bg-[#E9EFFF]/60 border border-[#315CF5]/30 space-y-3">
          <div>
            <h3 className="text-sm font-extrabold">Go further with AI</h3>
            <p className="text-xs text-[#5D6675] mt-1 leading-relaxed">Get a written report you can print, or ask questions about this place.</p>
          </div>
          <ReportButton analysis={analysis} />
          <button onClick={ask} className="w-full py-3 px-4 rounded-xl text-xs font-extrabold bg-white text-[#315CF5] border border-[#315CF5]/30 hover:bg-[#F3F6FF] flex items-center justify-center gap-2 cursor-pointer">
            <Sparkles className="w-4 h-4" /> Ask Obrix about this place
          </button>
        </section>

        <p className="flex items-start gap-2 text-[11px] text-[#5D6675] leading-relaxed">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>
            Based on {source.total_features?.toLocaleString('en-IN') ?? 'the'} OpenStreetMap features
            {source.source === 'stale-cache' && ' from an earlier download, because the live service is down'}
            {source.coverage != null && source.coverage < 0.98 && `. Only ${Math.round(source.coverage * 100)}% of this circle has map data, so the score is less reliable`}.
            {' '}Rent, footfall and income are not measured.
          </span>
        </p>
      </div>

      {activeReport && <ReportViewerModal report={activeReport} onClose={closeReportViewer} />}
    </div>
  )
}

function FactorList({ title, icon: Icon, items, box, color }) {
  if (!items?.length) return null
  return (
    <section className={`p-4 rounded-2xl border space-y-2 ${box}`}>
      <h3 className={`text-sm font-extrabold flex items-center gap-1.5 ${color}`}><Icon className="w-4 h-4" /> {title}</h3>
      <ul className="space-y-1.5 text-xs leading-relaxed list-disc pl-4">
        {items.map((text) => <li key={text}>{text}</li>)}
      </ul>
    </section>
  )
}
