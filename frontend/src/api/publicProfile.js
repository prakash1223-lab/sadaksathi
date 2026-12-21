import api from './client'

export const getPublicProfile = (publicId) =>
  api.get(`/users/public/${publicId}`)

export const getPublicProfileList = (publicId, tab, offset = 0, limit = 20) =>
  api.get(`/users/public/${publicId}/${tab}`, { params: { offset, limit } })
