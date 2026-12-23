/** Turn any request error into one sentence a person can act on. */
export function apiError(err, fallback = 'Something went wrong. Please try again.') {
  const data = err?.response?.data
  if (typeof data?.message === 'string' && data.message) return data.message
  if (typeof data?.error === 'string' && data.error) return data.error
  if (typeof data?.detail === 'string' && data.detail) return data.detail
  if (err?.code === 'ECONNABORTED') return 'The server took too long to answer. Please try again.'
  if (err && !err.response) return 'Cannot reach the server. Check your internet connection and try again.'
  return fallback
}
