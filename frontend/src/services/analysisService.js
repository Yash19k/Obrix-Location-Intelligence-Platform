import apiClient, { SLOW_TIMEOUT } from './apiClient'

const analysisService = {
  /** Runs the analysis; places without stored map data need up to half a minute. */
  create: (data) => apiClient.post('/analysis/', data, { timeout: SLOW_TIMEOUT }),
  list: (params) => apiClient.get('/analysis/', { params }),
  get: (id) => apiClient.get(`/analysis/${id}/`),
}

export default analysisService
