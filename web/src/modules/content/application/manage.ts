import { MutationError } from '../../../shared/errors'
import { checkVersion, type Revision } from '../../catalog/application/manage'
import type { PublicContent } from './storefront'

export type StoreSettings = Pick<
  PublicContent,
  'name' | 'whatsappNumber' | 'opensAt' | 'closesAt' | 'orderCutoff' | 'location'
> & { version: number }
export interface SettingsEditor {
  settings(): Promise<StoreSettings>
  saveSettings(actor: string, value: StoreSettings, changeContact: boolean): Promise<Revision>
}
export interface PromotionInput {
  title: string
  description: string
  startsAt: number
  endsAt: number
  photoId: string | null
  published: boolean
}
export type Promotion = PromotionInput & Revision
export interface PromotionEditor {
  promotion(id: string): Promise<Promotion>
  savePromotion(actor: string, input: PromotionInput, previous?: Promotion): Promise<Revision>
  archivePromotion(actor: string, previous: Promotion): Promise<Revision>
}

export async function editSettings(
  editor: SettingsEditor,
  actor: string,
  patch: StoreSettings & { confirmWhatsappNumber?: string | null },
) {
  const current = await editor.settings()
  checkVersion(current, patch.version)
  const { confirmWhatsappNumber, ...value } = patch
  const changing = current.whatsappNumber !== value.whatsappNumber
  if (changing && confirmWhatsappNumber !== value.whatsappNumber) {
    throw new MutationError(422, 'Konfirmasi kembali nomor WhatsApp toko.')
  }
  return editor.saveSettings(actor, value, changing)
}

export async function editPromotion(
  editor: PromotionEditor,
  actor: string,
  id: string,
  patch: Partial<PromotionInput> & { version: number },
) {
  const current = await editor.promotion(id)
  checkVersion(current, patch.version)
  // Validasi periode setelah PATCH agar perubahan satu tanggal saja ikut diperiksa.
  const value = { ...current, ...patch }
  if (value.startsAt >= value.endsAt)
    throw new MutationError(422, 'Waktu akhir promo harus sesudah waktu mulai.')
  return editor.savePromotion(actor, value, current)
}

export async function archivePromotion(
  editor: PromotionEditor,
  actor: string,
  id: string,
  version: number,
) {
  const current = await editor.promotion(id)
  checkVersion(current, version)
  return editor.archivePromotion(actor, current)
}
