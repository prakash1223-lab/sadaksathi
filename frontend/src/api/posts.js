import api from './client'

export const getPosts = (params = {}) =>
  api.get('/posts', { params })

export const getPost = (id) =>
  api.get(`/posts/${id}`)

export const createPost = (formData) =>
  api.post('/posts', formData, { headers: { 'Content-Type': 'multipart/form-data' } })

export const deletePost = (id) =>
  api.delete(`/posts/${id}`)

export const getSuggestions = (id, params = {}) =>
  api.get(`/posts/${id}/suggestions`, { params })

// body may include { text, parent_id } — parent_id creates a reply to that suggestion
export const addSuggestion = (id, body) =>
  api.post(`/posts/${id}/suggestions`, body)

export const deleteSuggestion = (suggId) =>
  api.delete(`/suggestions/${suggId}`)

export const voteHelpful = (suggId) =>
  api.post(`/suggestions/${suggId}/helpful`)

export const unvoteHelpful = (suggId) =>
  api.delete(`/suggestions/${suggId}/helpful`)

export const setBestSuggestion = (id, body) =>
  api.put(`/posts/${id}/best`, body)

export const setPostSolved = (id, body) =>
  api.put(`/posts/${id}/solved`, body)
