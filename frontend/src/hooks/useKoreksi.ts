import { useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

/** Admin mengatur jatah koreksi satu petugas (0-99). */
export function useAturJatah() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, jatah }: { userId: number; jatah: number }) =>
      api.patch(`/api/admin/users/${userId}/akses-edit`, { kuota_koreksi: jatah }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }),
  })
}

/** Simpan koreksi data terkunci. Mengembalikan sisa jatah dari server. */
export function useKoreksiPengolahan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ pengolahanId, body, alasan }: { pengolahanId: number; body: Record<string, unknown>; alasan: string }) =>
      (await api.patch<{ kuota_koreksi: number }>(`/api/pengolahan-gabah/${pengolahanId}/koreksi`, { ...body, alasan })).data.kuota_koreksi,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['me'] })
      void qc.invalidateQueries({ queryKey: ['pengolahan-gabah'] })
    },
  })
}
