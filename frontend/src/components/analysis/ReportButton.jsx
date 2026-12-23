import { useEffect, useRef, useState } from 'react'
import { FileText, Loader2 } from 'lucide-react'
import useReportStore from '@/store/reportStore'
import Modal from '@/components/ui/Modal'
import ErrorNote from '@/components/ui/ErrorNote'

/** Creates the written report. The user can stop waiting at any time. */
export default function ReportButton({ analysis }) {
  const generateReport = useReportStore((s) => s.generateReport)
  const [state, setState] = useState(null) // null | 'writing' | error text
  const [seconds, setSeconds] = useState(0)
  const controller = useRef(null)
  const writing = state === 'writing'

  useEffect(() => () => controller.current?.abort(), [])
  useEffect(() => {
    if (!writing) return undefined
    setSeconds(0)
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [writing])

  const start = async () => {
    controller.current = new AbortController()
    setState('writing')
    const res = await generateReport(analysis, controller.current.signal)
    if (!res.cancelled) setState(res.success ? null : res.error)
  }
  const stop = () => {
    controller.current?.abort()
    setState(null)
  }

  return (
    <>
      <button
        onClick={start}
        disabled={writing}
        className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-extrabold bg-[#315CF5] hover:bg-[#2448D8] text-white shadow-md transition-all disabled:opacity-50 cursor-pointer"
      >
        <FileText className="w-4 h-4" /> Create full report
      </button>

      {state && (
        <Modal label="Create report" onClose={stop} className="max-w-md">
          <div className="p-6 space-y-5">
            {writing ? (
              <div className="flex items-start gap-3" role="status">
                <Loader2 className="w-6 h-6 text-[#315CF5] animate-spin shrink-0" />
                <div>
                  <h3 className="text-base font-extrabold">Writing your report</h3>
                  <p className="text-xs text-[#5D6675] mt-1 leading-relaxed">
                    The AI turns the measured data into a written report. This can take up to 40 seconds.
                  </p>
                  <p className="text-xs font-mono text-[#5D6675] mt-2">{seconds} s</p>
                </div>
              </div>
            ) : (
              <>
                <h3 className="text-base font-extrabold">The report was not created</h3>
                <ErrorNote message={state} onRetry={start} />
              </>
            )}
            <div className="flex justify-end">
              <button onClick={stop} className="px-4 py-2 text-xs font-bold rounded-xl bg-white hover:bg-[#F6F8FC] text-[#5D6675] border border-[#DDE3EC] cursor-pointer">
                {writing ? 'Cancel' : 'Close'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
