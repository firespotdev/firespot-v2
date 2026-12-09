import { Types } from "mongoose";

export const SHOP_FIELDS =
  "businessName fullName businessImageUrl profilePhotoUrl verificationLevel planStatus";
export const CUSTOMER_FIELDS = "fullName profilePhotoUrl fullPhoneNumber";

export interface ShopRecord {
  _id: Types.ObjectId;
  businessName?: string;
  fullName?: string;
  businessImageUrl?: string;
  profilePhotoUrl?: string;
  verificationLevel?: "PRO" | "PROMAX" | null;
  planStatus?: string;
}

export interface CustomerRecord {
  _id: Types.ObjectId;
  fullName?: string;
  profilePhotoUrl?: string;
  fullPhoneNumber?: string;
}

export interface ChatCounterpart {
  id: string;
  name: string;
  imageUrl?: string;
  /** Shops only: the badge they've earned, as on their public profile. */
  verificationLevel?: "PRO" | "PROMAX" | null;
  /** Customers only: shown to the shop and used by its search. */
  phoneNumber?: string;
  /** Customers only: the shop's own record of them, for View profile. */
  profileId?: string;
}

/** A shop as its customers see it in chats. */
export function describeShop(shop: ShopRecord): ChatCounterpart {
  return {
    id: String(shop._id),
    name: shop.businessName || shop.fullName || "Firespot shop",
    imageUrl: shop.businessImageUrl || shop.profilePhotoUrl || undefined,
    verificationLevel:
      shop.planStatus === "verified" ? (shop.verificationLevel ?? null) : null,
  };
}

/** A customer as a shop sees them: by the name the shop saved, if any. */
export function describeCustomer(
  customer: CustomerRecord,
  saved?: { _id: Types.ObjectId; name: string },
): ChatCounterpart {
  return {
    id: String(customer._id),
    profileId: saved ? String(saved._id) : undefined,
    name:
      saved?.name ||
      customer.fullName ||
      customer.fullPhoneNumber ||
      "Firespot customer",
    imageUrl: customer.profilePhotoUrl || undefined,
    phoneNumber: customer.fullPhoneNumber,
  };
}

/** Whether a chat matches a search by name or phone number. */
export function matchesSearch(
  counterpart: ChatCounterpart,
  search: string,
): boolean {
  const term = search.trim().toLowerCase();
  if (!term) return true;
  if (counterpart.name.toLowerCase().includes(term)) return true;
  const digits = term.replace(/\D/g, "");
  const phone = (counterpart.phoneNumber ?? "").replace(/\D/g, "");
  // Match 0803… as well as +234803…
  const local = digits.replace(/^0/, "");
  return digits.length >= 3 && Boolean(phone) && phone.includes(local);
}
