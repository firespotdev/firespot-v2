/** A page in the web app, for links in messages. */
export function siteUrl(path: string): string {
  const site = process.env.FRONTEND_URL || "https://lite.firespot.co";
  return `${site.replace(/\/+$/, "")}${path}`;
}

/** +2348023456789 as 0802 345 6789; other numbers as they are. */
export function localPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const local = digits.startsWith("234") ? `0${digits.slice(3)}` : digits;
  return local.length === 11 && local.startsWith("0")
    ? `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`
    : phone;
}

/**
 * Plain SMS characters only: one curly quote or naira sign cuts each SMS part
 * from 160 characters to 70.
 */
export const plainSms = (text: string) =>
  text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[·–—]/g, "-")
    .replace(/₦\s?/g, "NGN ");

/** A push's title and body as one SMS, with the link last. */
export function customerSms(
  [title, body]: readonly [string, string],
  link?: string,
): string {
  const joiner = /[.?!]$/.test(title) ? " " : ". ";
  return plainSms(
    `Firespot: ${title}${body ? `${joiner}${body}` : ""}${link ? ` ${link}` : ""}`,
  );
}
