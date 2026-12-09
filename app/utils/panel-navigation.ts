import type { NavigationMenuItem } from '@nuxt/ui'

/** Personal links come first without a heading; the "Salon" heading only separates the salon links from them. */
export function panelNavigation(personal: NavigationMenuItem[], salon: NavigationMenuItem[]): NavigationMenuItem[] {
  if (!personal.length || !salon.length) {
    return [...personal, ...salon]
  }
  return [...personal, { label: 'Salon', type: 'label' }, ...salon]
}
