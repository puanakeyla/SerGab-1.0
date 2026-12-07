import axios from 'axios'
import { apiErrorMessage } from './apiError'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:8000',
  withCredentials: true,
  withXSRFToken: true,
  // Batas atas supaya permintaan di sinyal buruk tidak menggantung selamanya; longgar untuk unggah foto.
  timeout: 120_000,
  headers: {
    Accept: 'application/json',
  },
})

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config
    // 419 = token CSRF kedaluwarsa (tab dibiarkan lama). Ambil cookie baru lalu ulangi SEKALI.
    if (error.response?.status === 419 && config && !config._ulangCsrf) {
      config._ulangCsrf = true
      await api.get('/sanctum/csrf-cookie')
      return api(config)
    }
    const isMeCheck = config?.url?.includes('/api/me')
    if (error.response?.status === 401 && !isMeCheck && window.location.pathname !== '/login') {
      window.location.href = '/login'
    }
    return Promise.reject(error)
  },
)

/**
 * Pesan khusus (jaringan, 401/403/404/419/429/5xx, validasi) atau null bila tidak ada yang lebih
 * jelas dari fallback pemanggil. Rumusnya di lib/apiError.ts supaya satu untuk seluruh web.
 */
export function pesanKegagalan(error: unknown): string | null {
  return error ? apiErrorMessage(error, '') || null : null
}

export default api
