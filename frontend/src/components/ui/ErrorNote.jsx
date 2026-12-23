import { AlertTriangle, RefreshCw } from 'lucide-react'

export default function ErrorNote({ message, onRetry, className = '' }) {
  if (!message) return null
  return (
    <div role="alert" className={`flex items-center gap-3 p-3.5 rounded-xl bg-[#FEF3C7] border border-amber-300 text-amber-900 text-xs font-medium ${className}`}>
      <AlertTriangle className="w-4 h-4 shrink-0" />
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button onClick={onRetry} className="inline-flex items-center gap-1.5 font-bold hover:underline shrink-0 cursor-pointer">
          <RefreshCw className="w-3.5 h-3.5" /> Try again
        </button>
      )}
    </div>
  )
}
