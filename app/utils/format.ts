const priceFormatter = new Intl.NumberFormat('pl-PL', {
  style: 'currency',
  currency: 'PLN',
  minimumFractionDigits: 0
})

export function formatPrice(pln: number) {
  return priceFormatter.format(pln)
}

const ratingFormatter = new Intl.NumberFormat('pl-PL', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1
})

export function formatRating(rating: number) {
  return ratingFormatter.format(rating)
}

export function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) return `${rest} min`
  return rest ? `${hours} godz. ${rest} min` : `${hours} godz.`
}

export function normalizeForSearch(text: string) {
  return text
    .toLocaleLowerCase('pl-PL')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .trim()
}

const dateFormatter = new Intl.DateTimeFormat('pl-PL', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'long' })

/** "YYYY-MM-DD" as e.g. "śr., 17 grudnia". */
export function formatDate(date: string) {
  return dateFormatter.format(new Date(`${date}T00:00:00Z`))
}

const longDateFormatter = new Intl.DateTimeFormat('pl-PL', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })

/** "YYYY-MM-DD" as e.g. "środa", "17" and "grudnia", to lay out separately. */
export function formatDateParts(date: string) {
  const parts = longDateFormatter.formatToParts(new Date(`${date}T00:00:00Z`))
  const part = (type: 'weekday' | 'day' | 'month') => parts.find(entry => entry.type === type)!.value
  return { weekday: part('weekday'), day: part('day'), month: part('month') }
}

/** "10:00 – 18:00"; every page shows hour ranges through this, so they all look the same. */
export function formatHours(hours: { start_time: string, end_time: string }) {
  return `${hours.start_time} – ${hours.end_time}`
}
