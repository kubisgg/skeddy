import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import ConfirmDialog from '~/components/ConfirmDialog.vue'

const mounted: { unmount: () => void }[] = []
afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
})

async function mountDialog(loading: boolean) {
  const wrapper = await mountSuspended(ConfirmDialog, {
    props: { open: true, loading, title: 'Zarchiwizować: Skin fade?', description: 'Opis', confirmLabel: 'Archiwizuj' },
    attachTo: document.body
  })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

function dialogButton(label: string) {
  return [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(candidate => candidate.textContent?.trim() === label)!
}

describe('ConfirmDialog', () => {
  it('confirms and can be cancelled when idle', async () => {
    const wrapper = await mountDialog(false)
    dialogButton('Archiwizuj').click()
    expect(wrapper.emitted('confirm')).toHaveLength(1)

    dialogButton('Anuluj').click()
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('cannot be cancelled or dismissed while the action runs', async () => {
    const wrapper = await mountDialog(true)
    expect(dialogButton('Anuluj').disabled).toBe(true)
    const close = document.body.querySelector<HTMLButtonElement>('[role="dialog"] button[aria-label]')!
    expect(close.disabled).toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(wrapper.emitted('update:open')).toBeUndefined()
    expect(document.body.textContent).toContain('Zarchiwizować: Skin fade?')
  })
})
