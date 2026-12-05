import api from './client'
export const reverseGeocode = ({ lat, lng }) =>
  api.get('/geo/reverse', { params: { lat, lng } })
