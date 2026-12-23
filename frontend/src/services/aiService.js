import apiClient, { getAll, SLOW_TIMEOUT } from './apiClient'

const slow = { timeout: SLOW_TIMEOUT }

const aiService = {
  generateReport: (payload, signal) => apiClient.post('/ai/report/', payload, { ...slow, signal }),
  listReports: () => getAll('/reports/'),
  deleteReport: (id) => apiClient.delete(`/reports/${id}/`),
  regenerateReport: (id) => apiClient.post(`/reports/${id}/regenerate/`, null, slow),

  chat: (payload) => apiClient.post('/ai/chat/', payload, slow),
  listConversations: () => getAll('/ai/conversations/'),
  getConversation: (id) => apiClient.get(`/ai/conversations/${id}/`),
  updateConversation: (id, payload) => apiClient.patch(`/ai/conversations/${id}/`, payload),
  deleteConversation: (id) => apiClient.delete(`/ai/conversations/${id}/`),
  getMessages: (id) => getAll(`/ai/conversations/${id}/messages/`),
}

export default aiService
