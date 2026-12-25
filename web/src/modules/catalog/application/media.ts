import { MutationError } from '../../../shared/errors'

export interface Photo {
  bytes: Uint8Array
  width: number
  height: number
  contentType: 'image/webp'
}

export interface MediaLibrary {
  reserve(id: string, actorId: string): Promise<void>
  put(id: string, photo: Photo): Promise<void>
  complete(id: string, actorId: string, photo: Photo): Promise<void>
}

export async function addPhoto(
  library: MediaLibrary,
  convert: (data: Uint8Array, type: string) => Photo,
  id: string,
  actorId: string,
  bytes: Uint8Array,
  contentType: string,
) {
  if (!bytes.length || bytes.length > 3 * 1024 * 1024)
    throw new MutationError(413, 'Pilih satu foto hingga 3 MiB.')
  const photo = convert(bytes, contentType)
  if (photo.bytes.length > 3 * 1024 * 1024)
    throw new MutationError(413, 'Hasil konversi terlalu besar. Perkecil foto.')
  // Daftar pekerjaan tertunda bertahan bila R2 berhenti atau hasil batch tidak pasti.
  // Jangan hapus R2 pada timeout karena D1 mungkin sudah melakukan commit.
  await library.reserve(id, actorId)
  await library.put(id, photo)
  await library.complete(id, actorId, photo)
  return {
    id,
    version: 1,
    width: photo.width,
    height: photo.height,
    contentType: photo.contentType,
    sizeBytes: photo.bytes.length,
  }
}
