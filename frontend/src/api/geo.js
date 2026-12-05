import api from './client'

export const reverseGeocode = ({ lat, lng }) =>
  api.get('/geo/reverse', { params: { lat, lng } })

// Forward geocode (place name search) — proxied through the backend,
// never called client-direct to Nominatim.
export const searchPlace = (q) => api.get('/geo/search', { params: { q } })
