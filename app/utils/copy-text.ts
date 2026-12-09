// Browsers only expose navigator.clipboard in a secure context, so plain HTTP (a Tailscale preview, a LAN
// server) needs execCommand. That only copies during the click that started it, so it runs before any await.
function copyWithTextarea(text: string) {
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.setAttribute('aria-hidden', 'true')
  textarea.style.position = 'fixed'
  textarea.style.top = '0'
  textarea.style.left = '0'
  textarea.style.opacity = '0'
  // iOS zooms into focused fields with a smaller font.
  textarea.style.fontSize = '16px'

  const previouslyFocused = document.activeElement
  // A modal's focus trap pulls focus back from a field outside it; execCommand then copies nothing yet returns true.
  const container = previouslyFocused?.closest('[role="dialog"]') ?? document.body
  container.appendChild(textarea)
  try {
    textarea.focus({ preventScroll: true })
    textarea.select()
    textarea.setSelectionRange(0, text.length)
    return document.activeElement === textarea && document.execCommand('copy')
  } catch {
    return false
  } finally {
    textarea.remove()
    if (previouslyFocused instanceof HTMLElement) {
      previouslyFocused.focus({ preventScroll: true })
    }
  }
}

/** Copies text to the clipboard; resolves to false when the browser refuses. Call it directly from a click handler. */
export function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).then(() => true, () => copyWithTextarea(text))
  }
  return Promise.resolve(copyWithTextarea(text))
}
