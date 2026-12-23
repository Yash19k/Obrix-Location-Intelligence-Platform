import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

export default function AnalyzeLink({ children = 'Analyze a location' }) {
  return (
    <Link to="/analyze" className="inline-flex items-center justify-center gap-2 px-5 py-3 text-xs font-bold rounded-xl bg-[#315CF5] hover:bg-[#2448D8] text-white shadow-md transition-all shrink-0">
      {children} <ArrowRight className="w-4 h-4" />
    </Link>
  )
}
