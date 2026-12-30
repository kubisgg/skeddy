import { describe, expect, it } from 'vitest'
import { employeeTextLimits, parseEmployeeInput } from '../../shared/utils/employee-rules.ts'
import { isPermission, permissions } from '../../shared/utils/permissions.ts'

const valid = {
  name: ' Ola ',
  last_name: 'Nowak',
  email: ' Ola.Nowak@Example.COM ',
  job_title: 'Barber',
  category_ids: [2, 1, 2],
  active: false,
  permissions: ['services', 'services']
}

describe('parseEmployeeInput', () => {
  it('trims text, lowercases the email and drops duplicates', () => {
    expect(parseEmployeeInput(valid)).toEqual({
      data: { name: 'Ola', last_name: 'Nowak', email: 'ola.nowak@example.com', job_title: 'Barber', category_ids: [2, 1], active: false, permissions: ['services'] }
    })
  })

  it.each([null, 'text', 42])('reports every field for the body %j', (body) => {
    expect(parseEmployeeInput(body).issues?.map(issue => issue.field)).toEqual(['name', 'last_name', 'email', 'job_title', 'category_ids', 'active', 'permissions'])
  })

  it.each([
    ['a blank name', { name: '   ' }, { field: 'name', code: 'required' }],
    ['a numeric last name', { last_name: 7 }, { field: 'last_name', code: 'required' }],
    ['a missing email', { email: undefined }, { field: 'email', code: 'required' }],
    ['a malformed email', { email: 'ola@' }, { field: 'email', code: 'invalid' }],
    ['a too long email', { email: `${'x'.repeat(254)}@example.com` }, { field: 'email', code: 'invalid' }],
    ['a too long job title', { job_title: 'x'.repeat(employeeTextLimits.job_title + 1) }, { field: 'job_title', code: 'too_long' }],
    ['a text category id', { category_ids: ['1'] }, { field: 'category_ids', code: 'invalid' }],
    ['a zero category id', { category_ids: [0] }, { field: 'category_ids', code: 'invalid' }],
    ['a fractional category id', { category_ids: [1.5] }, { field: 'category_ids', code: 'invalid' }],
    ['a text activity flag', { active: 'true' }, { field: 'active', code: 'invalid' }],
    ['an unknown permission', { permissions: ['root'] }, { field: 'permissions', code: 'invalid' }],
    ['permissions that are not a list', { permissions: 'services' }, { field: 'permissions', code: 'invalid' }]
  ])('rejects %s', (_, override, issue) => {
    expect(parseEmployeeInput({ ...valid, ...override })).toEqual({ issues: [issue] })
  })

  it('accepts text at the length limit', () => {
    expect(parseEmployeeInput({ ...valid, name: 'x'.repeat(employeeTextLimits.name) }).data?.name).toHaveLength(employeeTextLimits.name)
  })
})

describe('permissions', () => {
  it('lists the sections that can be granted', () => {
    expect(permissions).toEqual(['services', 'bookings', 'schedules'])
  })

  it.each([['services', true], ['bookings', true], ['admin', false], [undefined, false]])('recognises %j: %s', (value, expected) => {
    expect(isPermission(value)).toBe(expected)
  })
})
