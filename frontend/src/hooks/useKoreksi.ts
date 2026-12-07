import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ambilJatah, aturJatah, kirimKoreksi } from '../lib/koreksi'

export function useJatahKoreksi(userId: number | undefined) {
  return useQuery({ queryKey: ['jatah-koreksi', userId], enabled: !!userId, queryFn: () => ambilJatah(userId!) })
}

export function useAturJatah() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, jatah }: { userId: number; jatah: number }) => aturJatah(userId, jatah),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['jatah-koreksi'] }),
  })
}

/** `body` (field koreksi) belum dikirim selama data contoh; disimpan di sini supaya kontraknya jelas. */
export function useKoreksiPengolahan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, alasan }: { pengolahanId: number; userId: number; body: Record<string, unknown>; alasan: string }) => kirimKoreksi(userId, alasan),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['jatah-koreksi'] })
      void qc.invalidateQueries({ queryKey: ['pengolahan-gabah'] })
    },
  })
}
