// Loads auth at startup, so a missing secret or URL stops the server instead of failing on the first auth request.
export default defineNitroPlugin(() => {
  void auth
})
