export type PublicBadge = "PRO" | "PROMAX";

/** The fields a shop's public badge is read from. */
export const PUBLIC_BADGE_FIELDS = "verificationLevel planStatus";

/** A shop's plan badge, shown to others only while its plan is verified. */
export function publicBadge(
  shop?: { planStatus?: string; verificationLevel?: string | null } | null,
): PublicBadge | null {
  if (shop?.planStatus !== "verified") return null;
  const level = shop.verificationLevel;
  return level === "PRO" || level === "PROMAX" ? level : null;
}
