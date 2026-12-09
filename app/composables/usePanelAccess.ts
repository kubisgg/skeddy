import type { panelAccess } from '~~/server/utils/panel-access'

/** What the signed-in staff member may open; panel.global.ts reloads it on every panel navigation. */
export function usePanelAccess() {
  return useState<ReturnType<typeof panelAccess> | null>('panel-access', () => null)
}
