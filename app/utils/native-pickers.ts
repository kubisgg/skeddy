type Device = Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'>

/**
 * iPhones and iPads get the system time and date wheels, which are easier to use by touch than typing into
 * segments. iPadOS reports itself as a Mac, so only its touch screen gives it away.
 */
export function prefersNativePickers(device: Device = navigator) {
  return /iPhone|iPad|iPod/.test(device.userAgent) || (device.platform === 'MacIntel' && device.maxTouchPoints > 1)
}
