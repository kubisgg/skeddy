/** Today's date in the salon, kept current when a panel page stays open past midnight. */
export function useSalonToday() {
  const today = ref(salonToday())
  const timer = setInterval(() => {
    today.value = salonToday()
  }, 60_000)
  onScopeDispose(() => clearInterval(timer))
  return today
}
