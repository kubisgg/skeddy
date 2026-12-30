import { describe, expect, it } from 'vitest'
import { bookingTextLimits, newAttemptId, parseBookingContact, parseBookingInput } from '../../shared/utils/booking-rules.ts'

const contact = { client_name: ' Anna ', client_last_name: ' Nowak ', client_phone: '600 700 800', client_email: ' Anna@Example.com ' }
const valid = { service_id: 1, employee_id: 'maya', date: '2030-01-07', start_time: '10:15', price: 80, duration_minutes: 45, attempt_id: newAttemptId(), ...contact }

describe('parseBookingContact', () => {
  it('trims the names and stores the phone in international format', () => {
    expect(parseBookingContact(contact)).toEqual({
      data: { client_name: 'Anna', client_last_name: 'Nowak', client_phone: '+48600700800', client_email: 'anna@example.com' }
    })
  })

  it.each([
    ['600-700-800', '+48600700800'],
    ['+48 600 700 800', '+48600700800'],
    ['0048 600 700 800', '+48600700800'],
    ['(22) 123 45 67', '+48221234567'],
    ['+49 (30) 123456', '+4930123456']
  ])('reads the phone %s as %s', (client_phone, expected) => {
    expect(parseBookingContact({ ...contact, client_phone }).data?.client_phone).toBe(expected)
  })

  it.each(['12345', '+48 600 700', '+48 600 700 8000', '48600700800', '600700800x', '+0123456789', '+1234567890123456'])('rejects the phone %s', (client_phone) => {
    expect(parseBookingContact({ ...contact, client_phone })).toEqual({ issues: [{ field: 'client_phone', code: 'invalid' }] })
  })

  it('rejects an address without a domain', () => {
    expect(parseBookingContact({ ...contact, client_email: 'anna@' })).toEqual({ issues: [{ field: 'client_email', code: 'invalid' }] })
  })

  it('limits the email to 254 characters', () => {
    const domain = '@example.com'
    const longest = 'x'.repeat(254 - domain.length) + domain
    expect(parseBookingContact({ ...contact, client_email: longest }).data?.client_email).toBe(longest)
    expect(parseBookingContact({ ...contact, client_email: `x${longest}` })).toEqual({ issues: [{ field: 'client_email', code: 'invalid' }] })
  })

  it.each([null, 'text', { client_name: ' ', client_last_name: 7, client_phone: '', client_email: ' ' }])('reports every missing field for %j', (body) => {
    expect(parseBookingContact(body).issues).toEqual([
      { field: 'client_name', code: 'required' },
      { field: 'client_last_name', code: 'required' },
      { field: 'client_phone', code: 'required' },
      { field: 'client_email', code: 'required' }
    ])
  })

  it('limits the length of both names', () => {
    const edge = 'x'.repeat(bookingTextLimits.client_name)
    expect(parseBookingContact({ ...contact, client_name: edge, client_last_name: edge }).issues).toBeUndefined()
    expect(parseBookingContact({ ...contact, client_name: `${edge}x`, client_last_name: `${edge}x` }).issues).toEqual([
      { field: 'client_name', code: 'too_long' },
      { field: 'client_last_name', code: 'too_long' }
    ])
  })
})

describe('parseBookingInput', () => {
  it('returns the visit together with the normalized contact', () => {
    expect(parseBookingInput({ ...valid, end_time: '23:00' })).toEqual({
      data: { service_id: 1, employee_id: 'maya', date: '2030-01-07', start_time: '10:15', price: 80, duration_minutes: 45, attempt_id: valid.attempt_id, client_name: 'Anna', client_last_name: 'Nowak', client_phone: '+48600700800', client_email: 'anna@example.com' }
    })
  })

  it.each([
    ['service_id', '1'],
    ['service_id', 0],
    ['employee_id', ''],
    ['employee_id', 5],
    ['date', '2030-02-30'],
    ['start_time', '24:00'],
    ['price', '80'],
    ['duration_minutes', undefined],
    ['attempt_id', 'x']
  ])('rejects %s = %j', (field, value) => {
    expect(parseBookingInput({ ...valid, [field]: value })).toEqual({ issues: [{ field, code: 'invalid' }] })
  })

  it('lists visit and contact problems together', () => {
    expect(parseBookingInput(null).issues?.map(issue => issue.field)).toEqual([
      'service_id', 'employee_id', 'date', 'start_time', 'price', 'duration_minutes', 'attempt_id', 'client_name', 'client_last_name', 'client_phone', 'client_email'
    ])
  })
})
