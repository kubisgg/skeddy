import { describe, expect, it } from 'vitest'
import { parseServiceInput, serviceLimits } from '../../shared/utils/service-rules.ts'

const valid = { name: ' Strzyżenie męskie ', category_id: 2, price: 80, duration_minutes: 45, active: false }

describe('parseServiceInput', () => {
  it('trims the name and keeps the numbers', () => {
    expect(parseServiceInput(valid)).toEqual({
      data: { name: 'Strzyżenie męskie', category_id: 2, price: 80, duration_minutes: 45, active: false }
    })
  })

  it.each([null, 'text', 42])('reports every field for the body %j', (body) => {
    expect(parseServiceInput(body).issues).toEqual([
      { field: 'name', code: 'required' },
      { field: 'category_id', code: 'required' },
      { field: 'price', code: 'required' },
      { field: 'duration_minutes', code: 'required' },
      { field: 'active', code: 'invalid' }
    ])
  })

  it.each([
    ['a blank name', { name: '   ' }, { field: 'name', code: 'required' }],
    ['a numeric name', { name: 7 }, { field: 'name', code: 'required' }],
    ['a too long name', { name: 'x'.repeat(serviceLimits.name + 1) }, { field: 'name', code: 'too_long' }],
    ['a cleared category', { category_id: null }, { field: 'category_id', code: 'required' }],
    ['a text category id', { category_id: '1' }, { field: 'category_id', code: 'invalid' }],
    ['a zero category id', { category_id: 0 }, { field: 'category_id', code: 'invalid' }],
    ['an empty price', { price: '' }, { field: 'price', code: 'required' }],
    ['a negative price', { price: -1 }, { field: 'price', code: 'invalid' }],
    ['a price with grosze', { price: 79.99 }, { field: 'price', code: 'invalid' }],
    ['a price above the limit', { price: serviceLimits.maxPrice + 1 }, { field: 'price', code: 'invalid' }],
    ['a cleared duration', { duration_minutes: null }, { field: 'duration_minutes', code: 'required' }],
    ['a duration below the minimum', { duration_minutes: 0 }, { field: 'duration_minutes', code: 'invalid' }],
    ['a duration off the 5-minute step', { duration_minutes: 42 }, { field: 'duration_minutes', code: 'invalid' }],
    ['a duration above the maximum', { duration_minutes: serviceLimits.maxDuration + 5 }, { field: 'duration_minutes', code: 'invalid' }],
    ['a text activity flag', { active: 'true' }, { field: 'active', code: 'invalid' }]
  ])('rejects %s', (_, override, issue) => {
    expect(parseServiceInput({ ...valid, ...override })).toEqual({ issues: [issue] })
  })

  it('accepts the edge values', () => {
    const edges = { name: 'x'.repeat(serviceLimits.name), price: 0, duration_minutes: serviceLimits.minDuration }
    expect(parseServiceInput({ ...valid, ...edges }).data).toMatchObject(edges)
    const upper = { price: serviceLimits.maxPrice, duration_minutes: serviceLimits.maxDuration }
    expect(parseServiceInput({ ...valid, ...upper }).data).toMatchObject(upper)
  })
})
