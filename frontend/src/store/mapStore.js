/**
 * Map, selected pin, analysis and comparison.
 *
 * Analyses take a moment. When the pin moves in the meantime, the late answer
 * belongs to the old pin and is dropped: every run takes a number, and only the
 * newest run may change the screen.
 */

import { create } from 'zustand'
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM } from '@/constants'
import analysisService from '@/services/analysisService'
import useAiChatStore from '@/store/aiChatStore'
import useAnalysisStore from '@/store/analysisStore'
import { apiError } from '@/lib/apiError'
import { resultOf, scoreOf } from '@/lib/analysis'
import { toNumber } from '@/lib/format'

let run = 0

const NO_RESULT = { analysisResult: null, analysisError: null, showPanel: false, isAnalyzing: false }
const NO_COMPARE = { compareMode: false, compareStep: null, locationA: null, locationB: null, comparePin: null, compareError: null, isComparing: false }

/** A zoom at which the whole search circle is visible. */
const zoomFor = (radius) => (radius <= 500 ? 16 : radius <= 1000 ? 15 : radius <= 2000 ? 14 : radius <= 5000 ? 13 : 12)

const useMapStore = create((set, get) => ({
  mapCenter: DEFAULT_MAP_CENTER,
  mapZoom: DEFAULT_MAP_ZOOM,
  mapStyle: 'street',
  showPlaces: true,

  selectedLat: null,
  selectedLon: null,
  isLocating: false,

  businessType: 'pharmacy',
  radius: 1000,

  ...NO_RESULT,
  loadingStored: false,
  ...NO_COMPARE,

  // ── Map ────────────────────────────────────────────────────────────────────
  setMapCenter: (center, zoom) => set({ mapCenter: center, ...(zoom === undefined ? {} : { mapZoom: zoom }) }),
  setMapStyle: (mapStyle) => set({ mapStyle }),
  togglePlaces: () => set((s) => ({ showPlaces: !s.showPlaces })),
  setLocating: (isLocating) => set({ isLocating }),
  setBusinessType: (businessType) => set({ businessType }),
  setRadius: (radius) => set({ radius }),

  selectCoordinates: (lat, lon) => {
    run += 1
    useAiChatStore.getState().clearContext()
    set({ selectedLat: lat, selectedLon: lon, mapCenter: [lat, lon], ...NO_RESULT })
  },

  clearSelection: () => {
    run += 1
    useAiChatStore.getState().clearContext()
    set({ selectedLat: null, selectedLon: null, ...NO_RESULT })
  },

  // ── Analysis ───────────────────────────────────────────────────────────────
  runAnalysis: async () => {
    const { selectedLat: lat, selectedLon: lon, radius, businessType, isAnalyzing } = get()
    if (lat === null || lon === null || isAnalyzing) return
    const mine = ++run
    set({
      ...NO_RESULT, isAnalyzing: true, loadingStored: false, showPanel: true,
      mapCenter: [lat, lon], mapZoom: zoomFor(radius),
    })
    const answer = await useAnalysisStore.getState().submitAnalysis({
      latitude: lat, longitude: lon, radius_m: radius, business_type: businessType,
    })
    if (mine !== run) return
    if (answer.success) set({ analysisResult: answer.data, isAnalyzing: false })
    else set({ analysisError: answer.error, isAnalyzing: false })
  },

  /** Show an earlier analysis. Lists only hold a summary, so the rest is loaded. */
  openAnalysis: async (id, summary = null) => {
    const mine = ++run
    useAiChatStore.getState().clearContext()
    const place = (a) => {
      const lat = toNumber(a.latitude)
      const lon = toNumber(a.longitude)
      return {
        selectedLat: lat, selectedLon: lon, mapCenter: [lat, lon], mapZoom: zoomFor(a.radius_m),
        businessType: a.business_type, radius: a.radius_m,
      }
    }
    set({ ...NO_COMPARE, ...NO_RESULT, isAnalyzing: true, loadingStored: true, showPanel: true, ...(summary ? place(summary) : {}) })
    try {
      const { data } = await analysisService.get(id)
      if (mine !== run) return
      set({
        ...place(data),
        isAnalyzing: false,
        analysisResult: resultOf(data) ? data : null,
        analysisError: resultOf(data) ? null : 'This analysis did not finish. Run it again to get a result.',
      })
    } catch (err) {
      if (mine !== run) return
      set({ isAnalyzing: false, analysisError: apiError(err, 'Could not load this analysis.') })
    }
  },

  closePanel: () => set({ showPanel: false, analysisError: null }),
  openPanel: () => set({ showPanel: true }),

  // ── Comparison ─────────────────────────────────────────────────────────────
  startCompareMode: () => {
    run += 1
    set({ ...NO_COMPARE, compareMode: true, compareStep: 'select_a', showPanel: false, isAnalyzing: false })
  },

  /** Use the analysis on screen as location A. */
  compareWithCurrent: () => {
    const { analysisResult } = get()
    if (scoreOf(analysisResult) === null) return
    set({ ...NO_COMPARE, compareMode: true, compareStep: 'select_b', locationA: analysisResult, showPanel: false })
  },

  exitCompareMode: () => {
    run += 1
    set(NO_COMPARE)
  },

  /** Analyse a clicked point as A or B. B always uses the settings of A. */
  compareAt: async (lat, lon) => {
    const { compareMode, compareStep, isComparing, locationA, businessType, radius } = get()
    if (!compareMode || isComparing || !['select_a', 'select_b'].includes(compareStep)) return
    const mine = ++run
    const second = compareStep === 'select_b'
    set({ isComparing: true, compareError: null, comparePin: [lat, lon] })
    const answer = await useAnalysisStore.getState().submitAnalysis({
      latitude: lat,
      longitude: lon,
      radius_m: second ? locationA.radius_m : radius,
      business_type: second ? locationA.business_type : businessType,
    })
    if (mine !== run) return
    if (!answer.success) {
      set({ isComparing: false, compareError: answer.error })
    } else if (second) {
      set({ isComparing: false, comparePin: null, locationB: answer.data, compareStep: 'complete' })
    } else {
      set({ isComparing: false, comparePin: null, locationA: answer.data, compareStep: 'select_b' })
    }
  },

  reset: () => {
    run += 1
    set({ selectedLat: null, selectedLon: null, mapCenter: DEFAULT_MAP_CENTER, mapZoom: DEFAULT_MAP_ZOOM, ...NO_RESULT, ...NO_COMPARE })
  },
}))

export default useMapStore
