import { describe, expect, it } from 'vitest'
import { formatDateParts, formatDuration, formatPrice, formatRating, normalizeForSearch } from '../../app/utils/format.ts'

// Intl output uses a no-break space between the amount and the currency.
const nbsp = (text: string) => text.replace(/\s/g, ' ')

describe('formatPrice', () => {
  it.each([[80, '80 zł'], [1250, '1250 zł'], [12345, '12 345 zł'], [79.5, '79,5 zł']])('formats %d', (pln, expected) => {
    expect(nbsp(formatPrice(pln))).toBe(expected)
  })
})

describe('formatRating', () => {
  it.each([[5, '5,0'], [4.25, '4,3'], [4.94, '4,9']])('formats %d with one decimal', (rating, expected) => {
    expect(formatRating(rating)).toBe(expected)
  })
})

describe('formatDuration', () => {
  it.each([[0, '0 min'], [45, '45 min'], [60, '1 godz.'], [75, '1 godz. 15 min'], [120, '2 godz.'], [135, '2 godz. 15 min']])('formats %d minutes', (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected)
  })
})

describe('formatDateParts', () => {
  it('splits the date and keeps the month in the form used after a day', () => {
    expect(formatDateParts('2030-01-09')).toEqual({ weekday: 'środa', day: '9', month: 'stycznia' })
  })
})

describe('normalizeForSearch', () => {
  it('lowercases, strips Polish diacritics and trims', () => {
    expect(normalizeForSearch('  Golenie BRZYTWĄ  ')).toBe('golenie brzytwa')
    expect(normalizeForSearch('Zażółć gęślą jaźń')).toBe('zazolc gesla jazn')
    expect(normalizeForSearch('ŁÓDŹ')).toBe('lodz')
  })
})
