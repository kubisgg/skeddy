import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText } from '../../app/utils/copy-text.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

class FakeElement {
  focus = vi.fn()
  closest = vi.fn((): unknown => null)
}

function stubDocument(execCommand: () => boolean, { takesFocus = true } = {}) {
  const textarea = {
    value: '',
    style: {} as Record<string, string>,
    setAttribute: vi.fn(),
    focus: vi.fn(() => {
      if (takesFocus) document.activeElement = textarea
    }),
    select: vi.fn(),
    setSelectionRange: vi.fn(),
    remove: vi.fn()
  }
  const previouslyFocused = new FakeElement()
  const document = {
    activeElement: previouslyFocused as unknown,
    body: { appendChild: vi.fn() },
    createElement: vi.fn(() => textarea),
    execCommand: vi.fn(execCommand)
  }
  vi.stubGlobal('HTMLElement', FakeElement)
  vi.stubGlobal('document', document)
  return { document, textarea, previouslyFocused }
}

describe('copyText', () => {
  it('uses the Clipboard API in a secure context', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    vi.stubGlobal('window', { isSecureContext: true })
    const { document } = stubDocument(() => true)

    await expect(copyText('k7mq-x3fa-29wd')).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledWith('k7mq-x3fa-29wd')
    expect(document.execCommand).not.toHaveBeenCalled()
  })

  it.each([
    ['without navigator.clipboard', {}, true],
    ['over plain HTTP, where the API exists but is refused', { clipboard: { writeText: vi.fn() } }, false]
  ])('copies with a hidden textarea during the click %s', async (_, navigator, isSecureContext) => {
    vi.stubGlobal('navigator', navigator)
    vi.stubGlobal('window', { isSecureContext })
    const { document, textarea, previouslyFocused } = stubDocument(() => true)

    const pending = copyText('k7mq-x3fa-29wd')
    // Browsers only allow execCommand('copy') inside the user gesture, so it must run before any await.
    expect(document.execCommand).toHaveBeenCalledWith('copy')
    await expect(pending).resolves.toBe(true)

    expect(textarea.value).toBe('k7mq-x3fa-29wd')
    expect(textarea.style).toMatchObject({ position: 'fixed', opacity: '0', fontSize: '16px' })
    expect(textarea.setSelectionRange).toHaveBeenCalledWith(0, 14)
    expect(document.body.appendChild).toHaveBeenCalledWith(textarea)
    expect(textarea.remove).toHaveBeenCalledOnce()
    expect(previouslyFocused.focus).toHaveBeenCalledOnce()
  })

  it('puts the textarea inside an open dialog, whose focus trap would otherwise keep the focus', async () => {
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('window', { isSecureContext: false })
    const { document, textarea, previouslyFocused } = stubDocument(() => true)
    const dialog = { appendChild: vi.fn() }
    previouslyFocused.closest.mockReturnValue(dialog)

    await expect(copyText('secret')).resolves.toBe(true)
    expect(previouslyFocused.closest).toHaveBeenCalledWith('[role="dialog"]')
    expect(dialog.appendChild).toHaveBeenCalledWith(textarea)
    expect(document.body.appendChild).not.toHaveBeenCalled()
  })

  it('reports a failure when the textarea cannot take the focus, since execCommand would copy nothing', async () => {
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('window', { isSecureContext: false })
    const { document } = stubDocument(() => true, { takesFocus: false })
    await expect(copyText('secret')).resolves.toBe(false)
    expect(document.execCommand).not.toHaveBeenCalled()
  })

  it.each([
    ['refuses', () => false],
    ['throws', () => {
      throw new Error('copy failed')
    }]
  ])('resolves to false and cleans up when execCommand %s', async (_, execCommand) => {
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('window', { isSecureContext: false })
    const { textarea } = stubDocument(execCommand)
    await expect(copyText('secret')).resolves.toBe(false)
    expect(textarea.remove).toHaveBeenCalledOnce()
  })

  it('falls back to the textarea when the Clipboard API rejects', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    vi.stubGlobal('window', { isSecureContext: true })
    const { document } = stubDocument(() => true)
    await expect(copyText('secret')).resolves.toBe(true)
    expect(document.execCommand).toHaveBeenCalledWith('copy')
  })

  it('does not refocus when nothing had focus', async () => {
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('window', { isSecureContext: false })
    const { document } = stubDocument(() => true)
    document.activeElement = null
    await expect(copyText('secret')).resolves.toBe(true)
    expect(document.body.appendChild).toHaveBeenCalled()
  })
})
