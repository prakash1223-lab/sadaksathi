import api from './client'

export const createFlag = (data) => api.post('/flags', data)
