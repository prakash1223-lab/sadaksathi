import api from './client'

export const login = (phone, password) => api.post('/auth/login', { phone, password })

export const googleAuth = (credential, phone) =>
  api.post('/auth/google', phone ? { credential, phone } : { credential })

export const register = (data) => api.post('/auth/register', data)

export const getMe = () => api.get('/auth/me')

export const getProfile = () => api.get('/users/profile')

export const updateProfile = (data) => api.patch('/users/profile', data)

export const changePassword = (data) => api.patch('/users/change-password', data)

export const getLeaderboard = () => api.get('/users/leaderboard')

export const uploadAvatar = (file) => {
  const form = new FormData()
  form.append('file', file)
  return api.post('/users/avatar', form)
}

export const removeAvatar = () => api.delete('/users/avatar')

// ── Forgot-password flow ───────────────────────────────────────────────────

export const sendOtp = (phone) =>
  api.post('/auth/otp/send', { phone, purpose: 'reset' }, { timeout: 60000 })

export const checkOtp = (phone, code) =>
  api.post('/auth/otp/check', { phone, purpose: 'reset', code }, { timeout: 60000 })

export const resetPassword = (otp_token, new_password) =>
  api.post('/auth/reset-password', { otp_token, new_password }, { timeout: 60000 })
