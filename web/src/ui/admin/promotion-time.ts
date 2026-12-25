export { wibInput as promotionTime, wibEpoch as promotionEpoch } from './wib-time'

export function promotionPhase(
  promo: { published: boolean; startsAt: number; endsAt: number },
  now: number,
) {
  if (!promo.published) return 'Draf'
  if (now < promo.startsAt) return 'Terjadwal'
  return now < promo.endsAt ? 'Tayang' : 'Berakhir'
}
