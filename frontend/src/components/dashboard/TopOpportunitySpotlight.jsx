import { useNavigate } from 'react-router-dom'
import { Sparkles, ArrowRight, Award } from 'lucide-react'
import useMapStore from '@/store/mapStore'
import useAiChatStore from '@/store/aiChatStore'
import { FACTOR_META } from '@/constants'
import { businessLabel, formatCoords, scoreTier } from '@/lib/format'
import { scoreOf } from '@/lib/analysis'

/** The best place so far. Only shown when it is actually good. */
export default function TopOpportunitySpotlight({ requests }) {
  const navigate = useNavigate()
  const openAnalysis = useMapStore((s) => s.openAnalysis)

  const best = requests.reduce((top, r) => ((scoreOf(r) ?? -1) > (scoreOf(top) ?? -1) ? r : top), null)
  const score = scoreOf(best)
  if (score === null || score < 60) return null

  const tier = scoreTier(score)
  const breakdown = best.result.score_breakdown || {}
  const factors = Object.entries(FACTOR_META).filter(([key, meta]) => !meta.extra && breakdown[key] != null)

  const open = () => {
    openAnalysis(best.id, best)
    navigate('/analyze')
  }
  const ask = () => {
    useAiChatStore.getState().openChat('single_analysis', best)
    navigate('/ask-obrix')
  }

  return (
    <section className="bg-white border border-[#43B96B]/60 rounded-2xl p-5 sm:p-6 shadow-md font-sans">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
        <div className="space-y-2">
          <h2 className="text-lg font-extrabold text-[#08111F] flex items-center gap-2">
            <Award className="w-5 h-5 text-[#217A40]" /> Your best place so far
          </h2>
          <p className="text-xs text-[#5D6675] font-medium">{businessLabel(best.business_type)} · {formatCoords(best.latitude, best.longitude)}</p>
          <p className="pt-1 flex items-center gap-3">
            <span className="text-4xl font-extrabold font-mono text-[#08111F]">{Math.round(score)}<span className="text-sm text-[#5D6675]">/100</span></span>
            <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${tier.badge}`}>{tier.label}</span>
          </p>
        </div>
        <dl className="space-y-2.5 bg-[#F6F8FC] p-3.5 rounded-xl border border-[#DDE3EC]">
          {factors.map(([key, { label }]) => (
            <div key={key}>
              <div className="flex justify-between text-xs font-medium mb-1">
                <dt className="text-[#5D6675]">{label}</dt>
                <dd className="font-mono font-bold text-[#08111F]">{Math.round(breakdown[key])}/100</dd>
              </div>
              <div className="h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                <div className="h-full" style={{ width: `${breakdown[key]}%`, backgroundColor: scoreTier(breakdown[key]).color }} />
              </div>
            </div>
          ))}
        </dl>
      </div>
      <div className="mt-5 pt-4 border-t border-[#DDE3EC] flex items-center justify-between">
        <button onClick={open} className="inline-flex items-center gap-1.5 text-xs font-bold text-[#315CF5] hover:text-[#2448D8] cursor-pointer">
          Open the analysis <ArrowRight className="w-3.5 h-3.5" />
        </button>
        <button onClick={ask} className="inline-flex items-center gap-1.5 bg-[#E9EFFF] hover:bg-[#315CF5] text-[#315CF5] hover:text-white text-xs font-bold px-3.5 py-1.5 rounded-full transition-all cursor-pointer">
          <Sparkles className="w-3.5 h-3.5" /> Ask Obrix
        </button>
      </div>
    </section>
  )
}
