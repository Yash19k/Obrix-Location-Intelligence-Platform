/** Who is signed in. Tokens live in localStorage; apiClient renews them. */

import { create } from 'zustand'
import { ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY, USER_KEY } from '@/constants'
import authService from '@/services/authService'
import { endSession, SESSION_EVENT } from '@/services/apiClient'
import { apiError } from '@/lib/apiError'

function storedUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || 'null')
  } catch {
    return null
  }
}

const useAuthStore = create((set) => ({
  user: storedUser(),
  accessToken: localStorage.getItem(ACCESS_TOKEN_KEY) || null,
  sessionExpired: false,
  isLoading: false,
  error: null,

  login: async (email, password) => {
    set({ isLoading: true, error: null })
    try {
      const { data } = await authService.login(email.trim(), password)
      localStorage.setItem(ACCESS_TOKEN_KEY, data.access)
      localStorage.setItem(REFRESH_TOKEN_KEY, data.refresh)
      localStorage.setItem(USER_KEY, JSON.stringify(data.user))
      set({ accessToken: data.access, user: data.user, isLoading: false, sessionExpired: false })
      return { success: true }
    } catch (err) {
      const message = apiError(err, 'Could not sign in. Please try again.')
      set({ error: message, isLoading: false })
      return { success: false, error: message }
    }
  },

  register: async (form) => {
    set({ isLoading: true, error: null })
    try {
      await authService.register({ ...form, email: form.email.trim() })
      set({ isLoading: false })
      return { success: true }
    } catch (err) {
      const message = apiError(err, 'Could not create the account.')
      set({ error: message, isLoading: false })
      return { success: false, error: message }
    }
  },

  logout: async () => {
    const refresh = localStorage.getItem(REFRESH_TOKEN_KEY)
    endSession()
    try {
      if (refresh) await authService.logout(refresh)
    } catch {
      // Signed out on this device either way.
    }
  },

  updateUser: (user) => {
    localStorage.setItem(USER_KEY, JSON.stringify(user))
    set({ user })
  },

  clearError: () => set({ error: null }),
}))

window.addEventListener(SESSION_EVENT, ({ detail }) => {
  if (detail.ended) useAuthStore.setState({ user: null, accessToken: null, sessionExpired: !!detail.expired })
  else useAuthStore.setState({ accessToken: detail.access })
})

// Signing in or out in another tab counts here too.
window.addEventListener('storage', (event) => {
  if (event.key !== ACCESS_TOKEN_KEY && event.key !== null) return
  useAuthStore.setState({ accessToken: localStorage.getItem(ACCESS_TOKEN_KEY), user: storedUser() })
})

export default useAuthStore
