import { create } from 'zustand'
import aiService from '@/services/aiService'
import { apiError } from '@/lib/apiError'
import { compactAnalysis } from '@/lib/analysis'

const useReportStore = create((set) => ({
  reports: [],
  activeReport: null,
  isGenerating: false,
  regeneratingId: null,
  isLoading: false,
  error: null,

  fetchReports: async () => {
    set({ isLoading: true, error: null })
    try {
      const { items } = await aiService.listReports()
      set({ reports: items, isLoading: false })
    } catch (err) {
      set({ isLoading: false, error: apiError(err, 'Could not load your reports.') })
    }
  },

  /** `signal` lets the user stop waiting; the report is then not opened. */
  generateReport: async (analysis, signal) => {
    set({ isGenerating: true })
    try {
      const payload = analysis.id ? { analysis_request_id: analysis.id } : { analysis_data: compactAnalysis(analysis) }
      const { data } = await aiService.generateReport(payload, signal)
      set((state) => ({ reports: [data, ...state.reports], activeReport: data }))
      return { success: true, data }
    } catch (err) {
      if (signal?.aborted) return { success: false, cancelled: true }
      return { success: false, error: apiError(err, 'Could not create the report.') }
    } finally {
      set({ isGenerating: false })
    }
  },

  regenerateReport: async (id) => {
    set({ regeneratingId: id })
    try {
      const { data } = await aiService.regenerateReport(id)
      set((state) => ({
        reports: state.reports.map((r) => (r.id === id ? data : r)),
        activeReport: state.activeReport?.id === id ? data : state.activeReport,
      }))
      return { success: true, data }
    } catch (err) {
      return { success: false, error: apiError(err, 'Could not rewrite the report.') }
    } finally {
      set({ regeneratingId: null })
    }
  },

  deleteReport: async (id) => {
    try {
      await aiService.deleteReport(id)
      set((state) => ({
        reports: state.reports.filter((r) => r.id !== id),
        activeReport: state.activeReport?.id === id ? null : state.activeReport,
      }))
      return { success: true }
    } catch (err) {
      return { success: false, error: apiError(err, 'Could not delete the report.') }
    }
  },

  setActiveReport: (report) => set({ activeReport: report }),
  closeReportViewer: () => set({ activeReport: null }),
}))

export default useReportStore
