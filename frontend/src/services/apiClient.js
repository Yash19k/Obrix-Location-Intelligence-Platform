/**
 * The one HTTP client of the app. It adds the access token, renews it when it has
 * expired and repeats the failed request.
 *
 * The backend replaces the refresh token on every renewal and refuses the old one
 * afterwards, so the new refresh token must be stored, and two tabs must not renew
 * at the same time.
 */

import axios from 'axios'
import { API_BASE_URL, ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY, USER_KEY } from '@/constants'

export const SLOW_TIMEOUT = 90_000
export const SESSION_EVENT = 'obrix:session'

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
})

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(ACCESS_TOKEN_KEY)
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

const announce = (detail) => window.dispatchEvent(new CustomEvent(SESSION_EVENT, { detail }))

export function endSession(expired = false) {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
  announce({ ended: true, expired })
}

async function renew(usedToken) {
  // Another tab may have renewed the session while this request was on its way.
  const current = localStorage.getItem(ACCESS_TOKEN_KEY)
  if (current && current !== usedToken) return current

  const refresh = localStorage.getItem(REFRESH_TOKEN_KEY)
  if (!refresh) {
    endSession(true)
    throw new Error('No session')
  }
  try {
    const { data } = await axios.post(`${API_BASE_URL}/auth/token/refresh/`, { refresh }, { timeout: 20_000 })
    localStorage.setItem(ACCESS_TOKEN_KEY, data.access)
    if (data.refresh) localStorage.setItem(REFRESH_TOKEN_KEY, data.refresh)
    announce({ access: data.access })
    return data.access
  } catch (err) {
    // Only a refusal ends the session. A network problem or a busy server does not.
    if ([400, 401].includes(err.response?.status)) endSession(true)
    throw err
  }
}

let renewing = null

function renewOnce(usedToken) {
  if (!renewing) {
    const task = () => renew(usedToken)
    renewing = (navigator.locks ? navigator.locks.request('obrix-renew-session', task) : task())
      .finally(() => { renewing = null })
  }
  return renewing
}

const NO_RENEWAL = ['/auth/login/', '/auth/register/', '/auth/logout/', '/auth/token/refresh/']

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config
    const renewable = error.response?.status === 401 && request && !request._retried && !NO_RENEWAL.includes(request.url)
    if (!renewable) return Promise.reject(error)

    request._retried = true
    try {
      const used = String(request.headers.Authorization || '').replace('Bearer ', '')
      await renewOnce(used)
    } catch {
      return Promise.reject(error)
    }
    return apiClient(request)
  },
)

/** Lists come in pages; the library pages of the app show everything. */
export async function getAll(url, maxPages = 5) {
  const items = []
  let count = 0
  for (let page = 1; page <= maxPages; page += 1) {
    const { data } = await apiClient.get(url, { params: { page, page_size: 100 } })
    if (Array.isArray(data)) return { items: data, count: data.length }
    items.push(...(data.results || []))
    count = data.count ?? items.length
    if (!data.next) break
  }
  return { items, count }
}

export default apiClient
