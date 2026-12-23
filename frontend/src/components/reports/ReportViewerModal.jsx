import toast from 'react-hot-toast'
import { Download, FileText, RefreshCw, X } from 'lucide-react'
import useReportStore from '@/store/reportStore'
import Modal from '@/components/ui/Modal'
import { businessLabel, formatCoords, formatDate, GRADE_STYLE, toNumber } from '@/lib/format'
import { printReport } from '@/lib/print'

const VERDICT = { YES: 'Worth pursuing', MAYBE: 'Needs a closer look', NO: 'Not recommended' }

function Section({ title, children }) {
  const empty = !children || (Array.isArray(children) && !children.some(Boolean))
  if (empty) return null
  return (
    <section className="p-4 rounded-2xl bg-[#F6F8FC] border border-[#DDE3EC] space-y-1.5 leading-relaxed">
      <h4 className="text-sm font-extrabold text-[#315CF5]">{title}</h4>
      {children}
    </section>
  )
}

const line = (label, value) => value && <p key={label}><strong>{label}:</strong> {value}</p>

function Quarter({ title, items, style }) {
  if (!items?.length) return null
  return (
    <div className={`p-3 rounded-xl border ${style}`}>
      <h5 className="font-bold mb-1">{title}</h5>
      <ul className="space-y-1 list-disc pl-4 text-[#08111F]">{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
    </div>
  )
}

export default function ReportViewerModal({ report, onClose }) {
  const { regenerateReport, regeneratingId } = useReportStore()
  const ai = report.ai_report_json || {}
  const swot = ai.swot || {}
  const risks = ai.risk_assessment || {}
  const rec = ai.investment_recommendation || {}
  const plan = ai.business_strategy || {}
  const ideas = [...(plan.marketing_ideas || []), ...(plan.business_improvements || [])]
  const score = toNumber(report.score)
  const rewriting = regeneratingId === report.id

  const rewrite = async () => {
    const res = await regenerateReport(report.id)
    if (res.success) toast.success('Report rewritten')
    else toast.error(res.error)
  }
  const print = () => printReport(report).catch(() => toast.error('Your browser blocked the print window.'))

  return (
    <Modal label="Report" onClose={onClose} className="max-w-4xl">
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#DDE3EC] bg-[#F6F8FC]">
        <div className="flex items-center gap-3 min-w-0">
          <FileText className="w-5 h-5 text-[#315CF5] shrink-0" />
          <div className="min-w-0">
            <h2 className="text-base font-extrabold truncate">{report.title}</h2>
            <p className="text-xs text-[#5D6675] font-medium mt-0.5">
              {businessLabel(report.business_type)} · {formatCoords(report.latitude, report.longitude)} · {formatDate(report.created_at)}
            </p>
          </div>
        </div>
        <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg text-[#5D6675] hover:bg-[#E2E8F0] cursor-pointer"><X className="w-5 h-5" /></button>
      </div>

      <div className={`flex-1 overflow-y-auto p-5 space-y-4 text-xs transition-opacity ${rewriting ? 'opacity-50' : ''}`}>
        {ai.generated_by === 'data' && (
          <p className="p-3 rounded-xl bg-[#FEF3C7] border border-amber-300 text-amber-900 font-medium">
            The AI was not available, so this report uses standard sentences with your measured data. Choose “Rewrite” to try again.
          </p>
        )}
        <div className={`p-4 rounded-2xl border ${GRADE_STYLE[rec.grade] || 'bg-[#F6F8FC] border-[#DDE3EC]'}`}>
          <h3 className="text-xl font-extrabold">
            {rec.grade ? `Grade ${rec.grade}` : 'No grade'}
            {VERDICT[rec.recommendation] && <span className="text-sm font-bold"> · {VERDICT[rec.recommendation]}</span>}
            {score !== null && <span className="text-sm font-bold"> · {score.toFixed(1)}/100</span>}
          </h3>
          {rec.reasoning && <p className="mt-1 text-[#08111F] leading-relaxed">{rec.reasoning}</p>}
        </div>

        <Section title="Summary">{ai.executive_summary}</Section>
        <div className="grid md:grid-cols-2 gap-4">
          <Section title="Location">{ai.location_overview}</Section>
          <Section title="What the score means">{ai.readiness_interpretation}</Section>
          <Section title="Accessibility">{ai.accessibility_analysis}</Section>
          <Section title="Competition">{ai.competitor_analysis}</Section>
        </div>
        <Section title="Surroundings">
          {ai.infrastructure_analysis && <p>{ai.infrastructure_analysis}</p>}
          {ai.nearby_amenities_summary && <p>{ai.nearby_amenities_summary}</p>}
        </Section>
        <div className="grid sm:grid-cols-2 gap-3">
          <Quarter title="Strengths" items={swot.strengths} style={GRADE_STYLE.A} />
          <Quarter title="Weaknesses" items={swot.weaknesses} style={GRADE_STYLE.D} />
          <Quarter title="Opportunities" items={swot.opportunities} style={GRADE_STYLE.B} />
          <Quarter title="Threats" items={swot.threats} style={GRADE_STYLE.C} />
        </div>
        <Section title="Risks">
          {line('Business', risks.business_risks)}
          {line('Accessibility', risks.accessibility_risks)}
          {line('Infrastructure', risks.infrastructure_risks)}
          {line('Market', risks.market_risks)}
        </Section>
        <Section title="Action plan">
          {line('Target customers', plan.target_customers)}
          {line('Opening hours', plan.best_operating_hours)}
          {line('Expansion', plan.expansion_opportunities)}
          {ideas.length > 0 && <ul key="ideas" className="list-disc pl-4 space-y-0.5">{ideas.map((t, i) => <li key={i}>{t}</li>)}</ul>}
        </Section>
        <Section title="Outlook">{ai.future_potential}</Section>
        <Section title="Conclusion">{ai.final_conclusion}</Section>
        <p className="text-[11px] text-[#5D6675]">
          Based on OpenStreetMap data. Rent, footfall and income are not measured. Visit the site before you decide.
        </p>
      </div>

      <div className="px-5 py-3.5 border-t border-[#DDE3EC] bg-[#F6F8FC] flex flex-wrap items-center gap-2">
        <button onClick={print} className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-[#315CF5] hover:bg-[#2448D8] text-white shadow-md cursor-pointer">
          <Download className="w-4 h-4" /> Print or save as PDF
        </button>
        <button onClick={rewrite} disabled={rewriting} className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-white border border-[#DDE3EC] text-[#5D6675] hover:bg-[#F3F6FF] hover:text-[#315CF5] disabled:opacity-50 cursor-pointer">
          <RefreshCw className={`w-4 h-4 ${rewriting ? 'animate-spin' : ''}`} /> {rewriting ? 'Rewriting…' : 'Rewrite'}
        </button>
      </div>
    </Modal>
  )
}
