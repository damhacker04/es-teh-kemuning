const WIB_OFFSET_SECONDS = 7 * 3600
const DAY = 86400

export function wibDay(now: Date) {
  const epoch = Math.floor(now.getTime() / 1000)
  const start = Math.floor((epoch + WIB_OFFSET_SECONDS) / DAY) * DAY - WIB_OFFSET_SECONDS
  return {
    date: new Date((epoch + WIB_OFFSET_SECONDS) * 1000).toISOString().slice(0, 10),
    start,
    end: start + DAY,
  }
}
