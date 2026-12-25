import { imageSize } from 'image-size'
import { PhotonImage } from '@cf-wasm/photon/workerd'
import { MutationError } from '../../../shared/errors'
import type { Photo } from '../application/media'

function invalid(): never {
  throw new MutationError(422, 'Foto rusak atau tidak sesuai dengan jenis yang dikirim.')
}

// Periksa tipe dan dimensi sebelum dekode. Simpan hanya piksel hasil enkode ulang,
// tanpa nama file pengguna, komentar, koordinat GPS atau metadata asli.
export function sanitizePhoto(bytes: Uint8Array, type: string): Photo {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(type))
    throw new MutationError(415, 'Gunakan satu foto PNG, JPEG atau WebP.')
  let image: PhotonImage | undefined
  try {
    const meta = imageSize(bytes)
    const actual = meta.type === 'jpg' ? 'jpeg' : meta.type
    if (type !== 'image/' + actual || !meta.width || !meta.height) invalid()
    if (meta.width > 2048 || meta.height > 2048 || meta.width * meta.height > 2_000_000)
      throw new MutationError(
        422,
        'Gunakan foto hingga 2 megapiksel dengan sisi maksimal 2048 piksel.',
      )
    image = PhotonImage.new_from_byteslice(bytes)
    if (image.get_width() !== meta.width || image.get_height() !== meta.height) invalid()
    return {
      width: meta.width,
      height: meta.height,
      contentType: 'image/webp',
      bytes: image.get_bytes_webp(),
    }
  } catch (error) {
    if (error instanceof MutationError) throw error
    return invalid()
  } finally {
    image?.free()
  }
}
