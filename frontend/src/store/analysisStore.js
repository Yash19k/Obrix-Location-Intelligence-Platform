/** The history of analyses and the request that creates one. */

import { create } from 'zustand'
import analysisService from '@/services/analysisService'
import { apiError } from '@/lib/apiError'

const useAnalysisStore = create((set) => ({
  requests: [],
  total: 0,
  isLoading: false,
  error: null,

  submitAnalysis: async (payload) => {
    try {
      const { data } = await analysisService.create(payload)
      set((state) => ({ requests: [data, ...state.requests], total: state.total + 1 }))
      return { success: true, data }
    } catch (err) {
      return {
        success: false,
        error: apiError(err, 'The analysis failed. Please try again.'),
        code: err.response?.data?.code || 'error',
      }
    }
  },

  fetchList: async () => {
    set({ isLoading: true, error: null })
    try {
      const { data } = await analysisService.list({ page_size: 50 })
      const requests = data.results || data
      set({ requests, total: data.count ?? requests.length, isLoading: false })
    } catch (err) {
      set({ isLoading: false, error: apiError(err, 'Could not load your analyses.') })
    }
  },
}))

export default useAnalysisStore
