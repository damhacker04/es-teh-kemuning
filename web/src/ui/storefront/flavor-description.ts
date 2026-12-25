const descriptions = new Map([
  ['original', 'Teh klasik untuk setiap suasana.'],
  ['hijau', 'Pilihan teh hijau untuk menemani jedamu.'],
  ['original-kampul', 'Teh original dengan irisan lemon yang segar.'],
  ['hijau-kampul', 'Teh hijau bertemu segarnya lemon.'],
  ['leci', 'Sentuhan rasa leci dalam teh favoritmu.'],
  ['apel', 'Sentuhan apel dalam teh favoritmu.'],
  ['jasmine', 'Aroma melati untuk menemani waktu santai.'],
  ['blackcurrant', 'Teh dengan rasa blackcurrant yang khas.'],
])

export function flavorDescription(slug: string) {
  return descriptions.get(slug) ?? ''
}
