import { describe, expect, it } from 'vitest'
import { panelNavigation } from '../../app/utils/panel-navigation.ts'

const mine = { label: 'Moje wizyty', to: '/panel/visits' }
const employees = { label: 'Pracownicy', to: '/panel/employees' }

describe('panelNavigation', () => {
  it('adds the Salon heading only between personal and salon links', () => {
    expect(panelNavigation([mine], [employees])).toEqual([mine, { label: 'Salon', type: 'label' }, employees])
  })

  it.each([
    ['only salon links', [], [employees], [employees]],
    ['only personal links', [mine], [], [mine]],
    ['no links', [], [], []]
  ])('has no heading with %s', (_, personal, salon, expected) => {
    expect(panelNavigation(personal, salon)).toEqual(expected)
  })
})
