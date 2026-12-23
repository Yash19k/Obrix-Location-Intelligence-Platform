import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Download, FileText, Loader2, MapPin, RefreshCw, Search, Trash2 } from 'lucide-react'
import useReportStore from '@/store/reportStore'
import ReportViewerModal from '@/components/reports/ReportViewerModal'
import Spinner from '@/components/ui/Spinner'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import ErrorNote from '@/components/ui/ErrorNote'
import ScoreBadge from '@/components/ui/ScoreBadge'
import AnalyzeLink from '@/components/ui/AnalyzeLink'
import { businessLabel, formatCoords, formatDate, GRADE_STYLE, toNumber } from '@/lib/format'
import { printReport } from '@/lib/print'

const byDate = (r) => new Date(r.created_at).getTime()
const byScore = (r) => toNumber(r.score) ?? -1
const SORTS = {
  newest: { label: 'Newest first', compare: (a, b) => byDate(b) - byDate(a) },
  oldest: { label: 'Oldest first', compare: (a, b) => byDate(a) - byDate(b) },
  best: { label: 'Highest score', compare: (a, b) => byScore(b) - byScore(a) },
  worst: { label: 'Lowest score', compare: (a, b) => byScore(a) - byScore(b) },
}
const field = 'w-full h-[44px] px-4 text-xs rounded-xl bg-white border border-[#DDE3EC] text-[#08111F] font-medium shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#315CF5]/20 focus:border-[#315CF5]'

export default function Reports() {
  const { reports, fetchReports, deleteReport, regenerateReport, regeneratingId, isLoading, error, activeReport, setActiveReport, closeReportViewer } = useReportStore()
  const [search, setSearch] = useState('')
  const [type, setType] = useState('all')
  const [sort, setSort] = useState('newest')

  useEffect(() => {
    fetchReports()
    return closeReportViewer
  }, [fetchReports, closeReportViewer])

  const types = useMemo(() => [...new Set(reports.map((r) => r.business_type).filter(Boolean))], [reports])
  const shown = useMemo(() => reports
    .filter((r) => (type === 'all' || r.business_type === type) && r.title.toLowerCase().includes(search.trim().toLowerCase()))
    .sort(SORTS[sort].compare), [reports, type, search, sort])

  const remove = async (report) => {
    if (!window.confirm(`Delete "${report.title}"?`)) return
    const res = await deleteReport(report.id)
    if (!res.success) toast.error(res.error)
  }
  const rewrite = async (report) => {
    const res = await regenerateReport(report.id)
    if (res.success) toast.success('Report rewritten')
    else toast.error(res.error)
  }
  const print = (report) => printReport(report).catch(() => toast.error('Your browser blocked the print window.'))
  const action = 'p-2 text-[#5D6675] hover:text-[#315CF5] hover:bg-[#F3F6FF] rounded-lg disabled:opacity-50 cursor-pointer'

  return (
    <div className="space-y-6 max-w-7xl mx-auto font-sans">
      <PageHeader icon={FileText} title="Reports" text="Written reports about the places you analyzed. Open one to read, print or rewrite it." action={<AnalyzeLink>New analysis</AnalyzeLink>} />
      <ErrorNote message={error} onRetry={fetchReports} />

      {reports.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="relative md:col-span-2">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A94A3]" />
            <input type="search" aria-label="Search reports" placeholder="Search reports" value={search} onChange={(e) => setSearch(e.target.value)} className={`${field} pl-10`} />
          </div>
          <select aria-label="Business type" value={type} onChange={(e) => setType(e.target.value)} className={field}>
            <option value="all">All business types</option>
            {types.map((t) => <option key={t} value={t}>{businessLabel(t)}</option>)}
          </select>
          <select aria-label="Order" value={sort} onChange={(e) => setSort(e.target.value)} className={field}>
            {Object.entries(SORTS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
      )}

      {isLoading && reports.length === 0 ? (
        <div className="py-20 flex justify-center"><Spinner size="lg" /></div>
      ) : reports.length === 0 && !error ? (
        <EmptyState icon={FileText} title="No reports yet" text="Analyze a place, then choose “Create full report” in the result." action={<AnalyzeLink />} />
      ) : reports.length > 0 && shown.length === 0 ? (
        <p className="py-12 text-center text-sm text-[#5D6675]">No report matches your search.</p>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {shown.map((report) => {
            const ai = report.ai_report_json || {}
            const grade = ai.investment_recommendation?.grade
            return (
              <li key={report.id} className="flex flex-col rounded-2xl bg-white border border-[#DDE3EC] hover:border-[#315CF5]/40 hover:shadow-md transition-all shadow-2xs">
                <button onClick={() => setActiveReport(report)} className="flex-1 w-full text-left p-5 pb-3 space-y-3 cursor-pointer rounded-2xl">
                  <span className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#315CF5]">{businessLabel(report.business_type)}</span>
                    {grade && <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${GRADE_STYLE[grade] || 'border-[#DDE3EC]'}`}>Grade {grade}</span>}
                    <ScoreBadge score={report.score} className="ml-auto" />
                  </span>
                  <span className="block text-sm font-extrabold text-[#08111F] line-clamp-2">{report.title}</span>
                  {ai.executive_summary && <span className="text-xs text-[#5D6675] line-clamp-3 leading-relaxed">{ai.executive_summary}</span>}
                  <span className="flex items-center gap-1 font-mono font-bold text-[11px] text-[#5D6675]">
                    <MapPin className="w-3.5 h-3.5 text-[#315CF5]" /> {formatCoords(report.latitude, report.longitude)}
                  </span>
                </button>
                <div className="px-5 pb-3 flex items-center text-[11px] text-[#5D6675]">
                  <span className="mr-auto">{formatDate(report.created_at)}</span>
                  <button onClick={() => print(report)} aria-label="Print or save as PDF" title="Print or save as PDF" className={action}><Download className="w-4 h-4" /></button>
                  <button onClick={() => rewrite(report)} disabled={regeneratingId !== null} aria-label="Rewrite" title="Rewrite" className={action}>
                    {regeneratingId === report.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                  </button>
                  <button onClick={() => remove(report)} aria-label="Delete" title="Delete" className="p-2 text-[#5D6675] hover:text-red-600 hover:bg-[#FEE2E2] rounded-lg cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {activeReport && <ReportViewerModal report={activeReport} onClose={closeReportViewer} />}
    </div>
  )
}
