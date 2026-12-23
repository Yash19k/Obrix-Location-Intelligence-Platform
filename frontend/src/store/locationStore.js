import { create } from 'zustand'
import locationService from '@/services/locationService'
import { apiError } from '@/lib/apiError'

const useLocationStore = create((set) => ({
  savedLocations: [],
  isLoading: false,
  isSaving: false,
  error: null,

  fetchLocations: async () => {
    set({ isLoading: true, error: null })
    try {
      const { items } = await locationService.list()
      set({ savedLocations: items, isLoading: false })
    } catch (err) {
      set({ isLoading: false, error: apiError(err, 'Could not load your saved locations.') })
    }
  },

  saveLocation: async (payload) => {
    set({ isSaving: true })
    try {
      const { data } = await locationService.create(payload)
      set((state) => ({ savedLocations: [data, ...state.savedLocations], isSaving: false }))
      return { success: true, data }
    } catch (err) {
      set({ isSaving: false })
      return { success: false, error: apiError(err, 'Could not save the location.') }
    }
  },

  deleteLocation: async (id) => {
    try {
      await locationService.delete(id)
      set((state) => ({ savedLocations: state.savedLocations.filter((loc) => loc.id !== id) }))
      return { success: true }
    } catch (err) {
      return { success: false, error: apiError(err, 'Could not delete the location.') }
    }
  },
}))

export default useLocationStore
