import apiClient from './apiClient'

const geocodeService = {
  /** Place search near a point -> { results: [{ name, detail, lat, lon }], complete } */
  search: (q, near, signal) =>
    apiClient.get('/geocode/', { params: { q, lat: near?.[0], lon: near?.[1] }, signal }),
}

export default geocodeService
