import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ArrowLeftRight, Award, Bookmark, Check, Download, Scale, Sparkles, X } from 'lucide-react'
import useLocationStore from '@/store/locationStore'
import useAiChatStore from '@/store/aiChatStore'
import Modal from '@/components/ui/Modal'
import { compareSites } from '@/lib/analysis'
import { businessLabel, formatCoords, formatDistance } from '@/lib/format'
import { printComparison } from '@/lib/print'

export default function LocationComparisonModal({ isOpen, ...props }) {
  if (!isOpen || !props.siteA || !props.siteB) return null
  return <Comparison {...props} />
}

function Comparison({ siteA, siteB, onClose, alreadySaved = false }) {
  const navigate = useNavigate()
  const { saveLocation, isSaving } = useLocationStore()
  const [saved, setSaved] = useState(alreadySaved)
  const comparison = compareSites(siteA, siteB)
  const { winner } = comparison
  const WinnerIcon = winner ? Award : Scale

  const save = async () => {
    const short = (s) => `${Number(s.latitude).toFixed(3)}, ${Number(s.longitude).toFixed(3)}`
    const res = await saveLocation({
      name: `${businessLabel(siteA.business_type)}: A (${short(siteA)}) or B (${short(siteB)})`,
      latitude: Number(siteA.latitude),
      longitude: Number(siteA.longitude),
      address: comparison.title,
      description: JSON.stringify({
        type: 'comparison',
        a_id: siteA.id,
        b_id: siteB.id,
        business_type: siteA.business_type,
        recScore: Math.max(comparison.scoreA ?? 0, comparison.scoreB ?? 0),
      }),
    })
    if (res.success) {
      setSaved(true)
      toast.success('Comparison saved')
    } else {
      toast.error(res.error)
    }
  }

  const ask = () => {
    useAiChatStore.getState().openChat('comparison', { primaryResult: siteA, secondaryResult: siteB })
    navigate('/ask-obrix')
  }

  const print = () => printComparison(siteA, siteB, comparison).catch(() => toast.error('Your browser blocked the print window.'))

  return (
    <Modal label="Location comparison" onClose={onClose}>
      <div className="flex items-center justify-between px-5 py-4 border-b border-[#DDE3EC] bg-[#F6F8FC]">
        <h2 className="text-base font-extrabold flex items-center gap-2.5">
          <ArrowLeftRight className="w-5 h-5 text-[#315CF5]" /> Location comparison
        </h2>
        <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg text-[#5D6675] hover:bg-[#E2E8F0] cursor-pointer"><X className="w-5 h-5" /></button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        <div className={`p-4 rounded-xl border flex items-start gap-3 ${winner ? 'bg-[#E7F7E9] border-[#43B96B]/30' : 'bg-[#F6F8FC] border-[#DDE3EC]'}`}>
          <WinnerIcon className={`w-6 h-6 shrink-0 ${winner ? 'text-[#217A40]' : 'text-[#5D6675]'}`} />
          <div>
            <h3 className="text-sm font-extrabold">{comparison.title}</h3>
            <p className="text-xs mt-1 leading-relaxed">{comparison.summary}</p>
          </div>
        </div>

        <div className="border border-[#DDE3EC] rounded-xl overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-[#DDE3EC] bg-[#F6F8FC] align-top">
                <th className="py-3 px-4 font-bold text-[#5D6675]">{businessLabel(siteA.business_type)}<br />{formatDistance(siteA.radius_m)} radius</th>
                {[['A', siteA, 'text-[#315CF5]'], ['B', siteB, 'text-[#7C3AED]']].map(([letter, site, color]) => (
                  <th key={letter} className="py-3 px-4 text-center">
                    <span className={`font-extrabold ${color}`}>Location {letter}</span>
                    <span className="block font-mono font-medium text-[11px] text-[#5D6675]">{formatCoords(site.latitude, site.longitude)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDE3EC]">
              {comparison.rows.map((r) => (
                <tr key={r.label}>
                  <td className="py-2.5 px-4 font-medium">{r.label}</td>
                  {['a', 'b'].map((side) => (
                    <td key={side} className={`py-2.5 px-4 text-center font-mono font-bold ${r.winner === side ? 'text-[#217A40] bg-[#E7F7E9]' : ''}`}>{r[side]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="px-5 py-3.5 border-t border-[#DDE3EC] bg-[#F6F8FC] flex flex-wrap items-center gap-2">
        <button onClick={save} disabled={isSaving || saved} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-white border border-[#DDE3EC] hover:bg-[#E9EFFF] disabled:opacity-60 cursor-pointer">
          {saved ? <Check className="w-4 h-4 text-[#217A40]" /> : <Bookmark className="w-4 h-4 text-[#315CF5]" />} {saved ? 'Saved' : 'Save'}
        </button>
        <button onClick={print} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-white border border-[#DDE3EC] hover:bg-[#E9EFFF] cursor-pointer">
          <Download className="w-4 h-4 text-[#315CF5]" /> Print or save as PDF
        </button>
        <button onClick={ask} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#315CF5] hover:bg-[#2448D8] text-white cursor-pointer sm:ml-auto">
          <Sparkles className="w-4 h-4" /> Ask Obrix about this
        </button>
      </div>
    </Modal>
  )
}
