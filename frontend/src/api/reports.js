import api from './client'

export const getReports = (params = {}) => api.get('/reports', { params })

export const getHeatmap = () => api.get('/reports/heatmap')

export const getReport = (id) => api.get(`/reports/${id}`)

export const createReport = (formData) =>
  api.post('/reports', formData, { headers: { 'Content-Type': 'multipart/form-data' } })

export const upvoteReport = (id) => api.post(`/reports/${id}/upvote`)

export const updateReport = (id, data) => api.patch(`/reports/${id}`, data)

export const deleteReport = (id) => api.delete(`/reports/${id}`)

export const analyzePhoto = (file) => {
  const fd = new FormData()
  fd.append('photo', file)
  return api.post('/ai/analyze', fd, { headers: { 'Content-Type': 'multipart/form-data' } })
}

// Report wizard (v2) — AI category suggestion for one photo (login required)
export const analyzeReportPhoto = (file) => {
  const fd = new FormData()
  fd.append('photo', file)
  return api.post('/reports/analyze', fd, { headers: { 'Content-Type': 'multipart/form-data' } })
}

// ── Comments ──────────────────────────────────────────────────────────────────
export const getComments  = (reportId)          => api.get(`/reports/${reportId}/comments/me`)
export const addComment   = (reportId, content) => api.post(`/reports/${reportId}/comments`, { content })
export const deleteComment = (commentId)        => api.delete(`/comments/${commentId}`)

// ── Reviews ───────────────────────────────────────────────────────────────────
export const getReviews  = (reportId)       => api.get(`/reports/${reportId}/reviews`)
export const addReview   = (reportId, data) => api.post(`/reports/${reportId}/reviews`, data)
export const deleteReview = (reviewId)      => api.delete(`/reviews/${reviewId}`)

// Report wizard (v2) step 2 — AI description generation (login required, 10/hour)
export const describeReport = ({ category, subcategory, severity, user_text, language }) =>
  api.post('/reports/describe', { category, subcategory, severity, user_text, language })

// Report wizard (v2) step 3 — nearby duplicate check (login required, 60/minute)
export const getNearbyReports = ({ lat, lng, category, radius = 50 }) =>
  api.get('/reports/nearby', { params: { lat, lng, category, radius } })

// Report wizard (v2) step 4 — final submit (multipart, login required)
export const submitReportV2 = (formData) =>
  api.post('/reports/v2', formData, { headers: { 'Content-Type': 'multipart/form-data' } })
