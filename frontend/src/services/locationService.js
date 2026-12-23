import apiClient, { getAll } from './apiClient'

const locationService = {
  list: () => getAll('/locations/'),
  create: (payload) => apiClient.post('/locations/', payload),
  delete: (id) => apiClient.delete(`/locations/${id}/`),
}

export default locationService
