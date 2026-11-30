import { File } from 'expo-file-system';
import Storage from 'expo-sqlite/kv-store';

/** Isian form tahap satu pengolahan yang belum terkirim. Foto = uri berkas terkompres di folderDraft. */
export type DraftPengolahan = { form: Record<string, string>; foto: string | null };

// Per user & per pengolahan: HP lapangan dipakai bergantian, draft tidak boleh terbaca akun lain.
const kunci = (userId: number, pengolahanId: number) => `draft_pengolahan_${userId}_${pengolahanId}`;

const masihAda = (uri: string | null | undefined) => (uri && new File(uri).exists ? uri : null);

export async function bacaDraft(userId: number, pengolahanId: number): Promise<DraftPengolahan | null> {
  const raw = await Storage.getItem(kunci(userId, pengolahanId));
  if (!raw) return null;
  const d: DraftPengolahan = JSON.parse(raw);
  return { form: d.form ?? {}, foto: masihAda(d.foto) };
}

export const simpanDraft = (userId: number, pengolahanId: number, draft: DraftPengolahan) =>
  Storage.setItem(kunci(userId, pengolahanId), JSON.stringify(draft));

/** Dipanggil setelah data terkirim: draft & berkas fotonya tidak dibutuhkan lagi. */
export async function hapusDraft(userId: number, pengolahanId: number) {
  const d = await bacaDraft(userId, pengolahanId);
  hapusBerkas(d?.foto);
  await Storage.removeItem(kunci(userId, pengolahanId));
}

export function hapusBerkas(uri: string | null | undefined) {
  if (!uri) return;
  const file = new File(uri);
  if (file.exists) file.delete();
}
