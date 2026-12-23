import axios from 'axios'
import { showGlobalToast } from '../utils/toast'

export const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const api = axios.create({
  baseURL: `${API_BASE}/api`,
  timeout: 30000,
  withCredentials: false,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

const RATE_LIMIT_MSG =
  'Too many requests. Please wait a moment and try again.\n' +
  '(धेरै अनुरोध भयो। केही बेर पर्खेर पुनः प्रयास गर्नुहोस्।)'

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('token')
      const path = window.location.pathname
      // Don't redirect if this is the bootstrap /auth/me call or we're already on auth pages
      const isAuthBootstrap = error.config?.url?.includes('/auth/me')
      const isAuthPage = ['/login', '/register', '/signup', '/forgot-password'].includes(path)
      if (!isAuthBootstrap && !isAuthPage) {
        window.location.href = '/login'
      }
    }

    if (error.response?.status === 429) {
      showGlobalToast(RATE_LIMIT_MSG, 'error')
    }

    return Promise.reject(error)
  }
)

export default api
