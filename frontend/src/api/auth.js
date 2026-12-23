import api from './client'

export const login = (phone, password) => api.post('/auth/login', { phone, password })

export const googleAuth = (credential, phone, otp_token) =>
  api.post('/auth/google', {
    credential,
    ...(phone ? { phone } : {}),
    ...(otp_token ? { otp_token } : {}),
  }, { timeout: 60000 })

export const register = (data) => api.post('/auth/register', data, { timeout: 60000 })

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

// ── Auth config ────────────────────────────────────────────────────────────

export const getAuthConfig = () => api.get('/auth/config', { timeout: 60000 })

// ── OTP flow ───────────────────────────────────────────────────────────────

export const sendOtp = (phone, purpose = 'reset') =>
  api.post('/auth/otp/send', { phone, purpose }, { timeout: 60000 })

export const checkOtp = (phone, code, purpose = 'reset') =>
  api.post('/auth/otp/check', { phone, purpose, code }, { timeout: 60000 })

export const resetPassword = (otp_token, new_password) =>
  api.post('/auth/reset-password', { otp_token, new_password }, { timeout: 60000 })
