/** "Theatre of Dreams Wuse" as "Wuse", where the shop is already known. */
export function placeName(spotName: string, shopName?: string) {
  const rest =
    shopName && spotName.toLowerCase().startsWith(shopName.toLowerCase())
      ? spotName.slice(shopName.length).replace(/^[\s·•,-]+/, '')
      : ''
  return rest || spotName
}
