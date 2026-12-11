import api from './client'

/**
 * Fetch explore feed reports.
 * params: { sort, category, q, lat, lng, skip, limit, public_only }
 */
export const getExploreReports = (params = {}) =>
  api.get('/reports', { params: { public_only: true, limit: 10, ...params } })

/**
 * Fetch weekly counts for the right panel.
 */
export const getWeeklyCounts = () => api.get('/reports/weekly-counts')
